// ── ABP Gantt Chart — Custom Split-Pane Implementation ───────────────────────
// v2.0  Inspired by modern PM tools (ClickUp/Monday style)
// Left: frozen task list pane | Right: SVG timeline pane
// No frappe-gantt dependency — custom SVG rendering

frappe.pages["abp-gantt"].on_page_load = function (wrapper) {
    const page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Project Gantt",
        single_column: true,
    });
    frappe.abp_gantt_page = new ABPGantt(page, wrapper);
};

// ─────────────────────────────────────────────────────────────────────────────
class ABPGantt {
    constructor(page, wrapper) {
        this.page    = page;
        this.wrapper = wrapper;
        this.$el     = $(wrapper).find(".page-content");

        // State
        this.project      = null;
        this.tasks        = [];
        this.view         = "W"; // D / W / M / Q
        this.today        = new Date();
        this.today.setHours(0, 0, 0, 0);

        // Layout constants
        this.ROW_H        = 38;
        this.HEADER_H     = 56;  // two-line header (month + week)
        this.LEFT_W       = 320; // task-list pane width
        this.COL_W        = { D: 28, W: 52, M: 90, Q: 110 }; // px per unit

        this._drag        = null; // active drag state

        this.setup_toolbar();
        this.render_shell();
        this.load_first();
    }

    // ── Toolbar ───────────────────────────────────────────────────────────────
    setup_toolbar() {
        this.proj_field = this.page.add_field({
            label: "Project", fieldtype: "Link", fieldname: "project",
            options: "ABP Project",
            change: () => {
                const v = this.proj_field.get_value();
                if (v) this.load(v);
            },
        });

        const views = [
            { label: "Day",     key: "D" },
            { label: "Week",    key: "W" },
            { label: "Month",   key: "M" },
            { label: "Quarter", key: "Q" },
        ];
        views.forEach(v => {
            this.page.add_button(__(v.label), () => {
                this.view = v.key;
                if (this.tasks.length) this.render_gantt();
            });
        });

        this.page.add_button(__("Today"), () => this.scroll_to_today());
        this.page.add_button(__("⟳"), () => { if (this.project) this.load(this.project); });

        this.page.add_button(__("+ Task"), () => this.new_task_dialog(), {
            icon: "octicon octicon-plus",
        });
    }

    // ── Shell HTML ────────────────────────────────────────────────────────────
    render_shell() {
        this.$el.html(`
            <div class="abpg-root">
                <!-- top legend / summary -->
                <div class="abpg-legend" id="abpg-legend"></div>
                <!-- main split pane -->
                <div class="abpg-split" id="abpg-split">
                    <!-- LEFT: task list -->
                    <div class="abpg-left" id="abpg-left" style="width:${this.LEFT_W}px;min-width:${this.LEFT_W}px">
                        <div class="abpg-left-header">
                            <div class="abpg-lh-wbs">WBS</div>
                            <div class="abpg-lh-name">Task Name</div>
                            <div class="abpg-lh-status">Status</div>
                        </div>
                        <div class="abpg-left-body" id="abpg-left-body"></div>
                    </div>

                    <!-- DIVIDER (draggable resize) -->
                    <div class="abpg-divider" id="abpg-divider"></div>

                    <!-- RIGHT: timeline -->
                    <div class="abpg-right" id="abpg-right">
                        <div class="abpg-timeline-wrap" id="abpg-timeline-wrap">
                            <canvas id="abpg-canvas" style="display:block;"></canvas>
                        </div>
                    </div>
                </div>

                <div class="abpg-empty" id="abpg-empty" style="display:none">
                    <div class="abpg-empty-inner">
                        <div class="abpg-empty-icon">📅</div>
                        <p>No tasks with dates found.<br>
                           Add <strong>Due Date</strong> to tasks to display them here.</p>
                    </div>
                </div>
                <div class="abpg-loading" id="abpg-loading">
                    <div class="abpg-spinner"></div>
                </div>
            </div>
        `);

        this.init_divider_drag();
    }

    // ── Divider resize ────────────────────────────────────────────────────────
    init_divider_drag() {
        const divider = document.getElementById("abpg-divider");
        let startX, startW;
        divider.addEventListener("mousedown", e => {
            startX = e.clientX;
            startW = this.LEFT_W;
            document.addEventListener("mousemove", onMove);
            document.addEventListener("mouseup", onUp);
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
        });
        const onMove = e => {
            const delta = e.clientX - startX;
            this.LEFT_W = Math.max(200, Math.min(500, startW + delta));
            document.getElementById("abpg-left").style.width    = this.LEFT_W + "px";
            document.getElementById("abpg-left").style.minWidth = this.LEFT_W + "px";
            if (this.tasks.length) this.render_gantt();
        };
        const onUp = () => {
            document.removeEventListener("mousemove", onMove);
            document.removeEventListener("mouseup", onUp);
            document.body.style.cursor = "";
            document.body.style.userSelect = "";
        };
    }

    // ── Load first project ────────────────────────────────────────────────────
    load_first() {
        frappe.call({
            method: "frappe.client.get_list",
            args: { doctype: "ABP Project", filters: { status: ["not in", ["Cancelled"]] }, fields: ["name"], limit: 1 },
            callback: r => {
                if (r.message && r.message.length) {
                    this.proj_field.set_value(r.message[0].name);
                    this.load(r.message[0].name);
                } else {
                    this.set_loading(false);
                    document.getElementById("abpg-empty").style.display = "flex";
                }
            },
        });
    }

    // ── Load project tasks ────────────────────────────────────────────────────
    load(project) {
        this.project = project;
        this.set_loading(true);
        document.getElementById("abpg-empty").style.display = "none";

        frappe.call({
            method: "project_abp.project_abp.page.abp_gantt.abp_gantt.get_gantt_data",
            args: { project },
            callback: r => {
                this.set_loading(false);
                const raw = r.message || [];
                if (!raw.length) {
                    document.getElementById("abpg-empty").style.display = "flex";
                    document.getElementById("abpg-split").style.display = "none";
                    return;
                }
                document.getElementById("abpg-split").style.display = "flex";
                this.tasks = raw.map((t, i) => ({
                    ...t,
                    idx:   i,
                    start: this.parse_date(t.start),
                    end:   this.parse_date(t.end),
                }));
                this.render_gantt();
                this.render_legend();
            },
        });
    }

    // ── Master render ─────────────────────────────────────────────────────────
    render_gantt() {
        this.page.set_title(`${this.project} — Gantt`);
        this.build_date_range();
        this.render_left_pane();
        this.render_canvas();
    }

    // ── Date range ────────────────────────────────────────────────────────────
    build_date_range() {
        const dates = this.tasks.flatMap(t => [t.start, t.end]).filter(Boolean);
        let min = new Date(Math.min(...dates));
        let max = new Date(Math.max(...dates));

        // Pad by 2 units on each side
        const pad = { D: 7, W: 14, M: 30, Q: 60 }[this.view];
        min = this.add_days(min, -pad);
        max = this.add_days(max,  pad);

        // Snap to week/month boundaries
        if (this.view !== "D") {
            min = this.start_of_week(min);
            max = this.end_of_week(max);
        }

        this.range_start = min;
        this.range_end   = max;
        this.cols        = this.build_cols(min, max);
    }

    build_cols(start, end) {
        const cols = [];
        let d = new Date(start);
        while (d <= end) {
            if (this.view === "D") {
                cols.push({ date: new Date(d), label: this.fmt(d, "dd"), sublabel: "" });
                d = this.add_days(d, 1);
            } else if (this.view === "W") {
                const we = this.add_days(d, 6);
                cols.push({ date: new Date(d), label: this.fmt(d, "MMM d"), sublabel: `–${this.fmt(we, "d")}` });
                d = this.add_days(d, 7);
            } else if (this.view === "M") {
                cols.push({ date: new Date(d), label: this.fmt(d, "MMM"), sublabel: String(d.getFullYear()) });
                d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
            } else {
                const qEnd = new Date(d.getFullYear(), d.getMonth() + 3, 0);
                const qN   = Math.floor(d.getMonth() / 3) + 1;
                cols.push({ date: new Date(d), label: `Q${qN}`, sublabel: String(d.getFullYear()) });
                d = new Date(qEnd.getFullYear(), qEnd.getMonth() + 1, 1);
            }
        }
        return cols;
    }

    // ── Left pane (task list) ─────────────────────────────────────────────────
    render_left_pane() {
        const body    = document.getElementById("abpg-left-body");
        body.innerHTML = "";

        const PCOLORS = { Critical:"#ef4444",Urgent:"#f97316",High:"#eab308",Medium:"#06b6d4",Low:"#6b7280",Lowest:"#9ca3af" };
        const SCOLORS = { Open:"#6b7280","In Progress":"#f97316","In Review":"#8b5cf6",Done:"#22c55e",Cancelled:"#ef4444" };
        const ICONS   = { Bug:"🐛",Story:"📖",Epic:"⚡",Improvement:"✨",Task:"✅" };

        this.tasks.forEach((t, i) => {
            const sc = SCOLORS[t.status] || "#6b7280";
            const pc = PCOLORS[t.priority] || "#6b7280";
            const ic = ICONS[t.task_type] || "✅";
            const row = document.createElement("div");
            row.className   = "abpg-lrow" + (i % 2 === 0 ? "" : " abpg-lrow-alt");
            row.style.height = this.ROW_H + "px";
            row.dataset.idx = i;
            row.innerHTML = `
                <div class="abpg-lrow-wbs">
                    <span class="abpg-prio-dot" style="background:${pc}" title="${t.priority||''}"></span>
                    <span class="abpg-status-check" style="border-color:${sc};color:${sc}">
                        ${t.status==="Done"?"✓":"○"}
                    </span>
                </div>
                <div class="abpg-lrow-name">
                    <span class="abpg-type-ic">${ic}</span>
                    <span class="abpg-task-nm" title="${this.esc(t.name)}">${this.esc(t.name)}</span>
                </div>
                <div class="abpg-lrow-status">
                    <span class="abpg-status-pill" style="background:${sc}22;color:${sc};border:1px solid ${sc}44">
                        ${t.status||"Open"}
                    </span>
                </div>`;

            row.addEventListener("click", () => frappe.set_route("Form", "ABP Task", t.id));
            body.appendChild(row);
        });

        // sync scroll between left and canvas
        body.addEventListener("scroll", () => {
            const wrap = document.getElementById("abpg-timeline-wrap");
            if (wrap) wrap.scrollTop = body.scrollTop;
        });
    }

    // ── Canvas (SVG-like rendering via Canvas 2D) ─────────────────────────────
    render_canvas() {
        const canvas    = document.getElementById("abpg-canvas");
        const wrap      = document.getElementById("abpg-right");
        const CW        = this.COL_W[this.view];
        const totalW    = this.cols.length * CW;
        const totalH    = this.HEADER_H + this.tasks.length * this.ROW_H;

        canvas.width    = totalW;
        canvas.height   = totalH;
        canvas.style.width  = totalW + "px";
        canvas.style.height = totalH + "px";

        const ctx = canvas.getContext("2d");
        const dpr = window.devicePixelRatio || 1;

        // HiDPI
        canvas.width  = totalW  * dpr;
        canvas.height = totalH  * dpr;
        ctx.scale(dpr, dpr);
        canvas.style.width  = totalW  + "px";
        canvas.style.height = totalH  + "px";

        // ── Background ──────────────────────────────────────────────────────
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, totalW, totalH);

        // ── Alternating row stripes ──────────────────────────────────────────
        this.tasks.forEach((_, i) => {
            const y = this.HEADER_H + i * this.ROW_H;
            ctx.fillStyle = i % 2 === 0 ? "#ffffff" : "#f8fafc";
            ctx.fillRect(0, y, totalW, this.ROW_H);
        });

        // ── Column separators + header ───────────────────────────────────────
        this.cols.forEach((col, ci) => {
            const x   = ci * CW;
            const isToday = this.same_period(col.date, this.today);

            // Column bg
            if (isToday) {
                ctx.fillStyle = "rgba(59,130,246,0.04)";
                ctx.fillRect(x, 0, CW, totalH);
            }

            // Header cell bg
            ctx.fillStyle = "#f1f5f9";
            ctx.fillRect(x, 0, CW, this.HEADER_H);

            // Header top border
            ctx.fillStyle = "#e2e8f0";
            ctx.fillRect(x, 0, CW, 1);
            ctx.fillRect(x, this.HEADER_H - 1, CW, 1);

            // Header text — main label
            ctx.fillStyle = isToday ? "#1d4ed8" : "#374151";
            ctx.font = `600 11px 'DM Sans', 'Segoe UI', sans-serif`;
            ctx.textAlign = "center";
            ctx.fillText(col.label, x + CW / 2, 22, CW - 4);

            // Header sub-label
            if (col.sublabel) {
                ctx.fillStyle = "#94a3b8";
                ctx.font = `400 10px 'DM Sans', 'Segoe UI', sans-serif`;
                ctx.fillText(col.sublabel, x + CW / 2, 40, CW - 4);
            }

            // Column vertical line
            ctx.strokeStyle = "#e2e8f0";
            ctx.lineWidth   = 1;
            ctx.beginPath();
            ctx.moveTo(x, this.HEADER_H);
            ctx.lineTo(x, totalH);
            ctx.stroke();
        });

        // ── Today vertical line ──────────────────────────────────────────────
        const todayX = this.date_to_x(this.today, CW);
        if (todayX >= 0 && todayX <= totalW) {
            ctx.strokeStyle = "#3b82f6";
            ctx.lineWidth   = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(todayX, this.HEADER_H);
            ctx.lineTo(todayX, totalH);
            ctx.stroke();
            ctx.setLineDash([]);

            // Today label
            ctx.fillStyle = "#3b82f6";
            ctx.font = `700 10px 'DM Sans', 'Segoe UI', sans-serif`;
            ctx.textAlign = "center";
            ctx.fillText("TODAY", todayX, 50);
        }

        // ── Bars ─────────────────────────────────────────────────────────────
        const BAR_H  = 22;
        const BAR_Y  = (this.ROW_H - BAR_H) / 2;
        const RADIUS = 5;

        const PCOLOR = {
            Critical:"#ef4444",Urgent:"#f97316",High:"#eab308",
            Medium:"#3b82f6",Low:"#64748b",Lowest:"#94a3b8"
        };

        this.tasks.forEach((t, i) => {
            if (!t.start || !t.end) return;

            const x1 = this.date_to_x(t.start, CW);
            const x2 = this.date_to_x(t.end, CW) + CW;
            const w  = Math.max(CW * 0.7, x2 - x1);
            const y  = this.HEADER_H + i * this.ROW_H + BAR_Y;
            const baseColor = PCOLOR[t.priority] || "#3b82f6";
            const isDone    = t.status === "Done";

            // Draw rounded bar
            this.round_rect(ctx, x1, y, w, BAR_H, RADIUS,
                isDone ? "#22c55e" : baseColor + "cc",
                isDone ? "#16a34a" : baseColor);

            // Progress fill
            const prog = (t.progress || 0) / 100;
            if (prog > 0 && prog < 1) {
                ctx.save();
                ctx.beginPath();
                this.round_rect_path(ctx, x1, y, w, BAR_H, RADIUS);
                ctx.clip();
                ctx.fillStyle = "rgba(0,0,0,0.18)";
                ctx.fillRect(x1 + w * prog, y, w * (1 - prog), BAR_H);
                ctx.restore();
            }

            // Label inside bar
            const label = t.name.length > 22 ? t.name.slice(0, 20) + "…" : t.name;
            ctx.fillStyle = "#fff";
            ctx.font = `500 11px 'DM Sans', 'Segoe UI', sans-serif`;
            ctx.textAlign = "left";
            ctx.fillText(label, x1 + 8, y + BAR_H / 2 + 4, w - 16);

            // Progress % badge on right
            if (t.progress > 0) {
                const badge = `${t.progress}%`;
                ctx.fillStyle = "rgba(255,255,255,0.85)";
                ctx.font = `700 10px 'DM Sans', 'Segoe UI', sans-serif`;
                ctx.textAlign = "right";
                ctx.fillText(badge, x1 + w - 6, y + BAR_H / 2 + 3.5);
            }

            // Hover / click tracking stored per-row
            t._bar = { x: x1, y: y, w, h: BAR_H };
        });

        // ── Canvas click handler (open task form) ────────────────────────────
        canvas.onclick = (e) => {
            const rect   = canvas.getBoundingClientRect();
            const mx     = e.clientX - rect.left;
            const my     = e.clientY - rect.top;
            const rowIdx = Math.floor((my - this.HEADER_H) / this.ROW_H);
            if (rowIdx >= 0 && rowIdx < this.tasks.length) {
                const t = this.tasks[rowIdx];
                if (t._bar && mx >= t._bar.x && mx <= t._bar.x + t._bar.w) {
                    frappe.set_route("Form", "ABP Task", t.id);
                }
            }
        };

        // cursor change on hover
        canvas.onmousemove = (e) => {
            const rect   = canvas.getBoundingClientRect();
            const mx     = e.clientX - rect.left;
            const my     = e.clientY - rect.top;
            const rowIdx = Math.floor((my - this.HEADER_H) / this.ROW_H);
            let hit = false;
            if (rowIdx >= 0 && rowIdx < this.tasks.length) {
                const t = this.tasks[rowIdx];
                if (t._bar && mx >= t._bar.x && mx <= t._bar.x + t._bar.w) hit = true;
            }
            canvas.style.cursor = hit ? "pointer" : "default";
        };

        // ── Sync timeline scroll with left pane ──────────────────────────────
        const timelineWrap = document.getElementById("abpg-timeline-wrap");
        timelineWrap.onscroll = () => {
            const leftBody = document.getElementById("abpg-left-body");
            if (leftBody) leftBody.scrollTop = timelineWrap.scrollTop;
        };
    }

    // ── Scroll to today ───────────────────────────────────────────────────────
    scroll_to_today() {
        const CW   = this.COL_W[this.view];
        const x    = this.date_to_x(this.today, CW);
        const wrap = document.getElementById("abpg-timeline-wrap");
        if (wrap) wrap.scrollLeft = Math.max(0, x - wrap.clientWidth / 2);
    }

    // ── Legend / summary bar ──────────────────────────────────────────────────
    render_legend() {
        const total = this.tasks.length;
        const done  = this.tasks.filter(t => t.status === "Done").length;
        const pct   = total ? Math.round(done / total * 100) : 0;
        const pcolors = { Critical:"#ef4444",Urgent:"#f97316",High:"#eab308",Medium:"#3b82f6",Low:"#64748b",Lowest:"#94a3b8" };
        const priorities = [...new Set(this.tasks.map(t => t.priority).filter(Boolean))];

        document.getElementById("abpg-legend").innerHTML = `
            <div class="abpg-legend-inner">
                <div class="abpg-legend-pills">
                    ${priorities.map(p => `
                        <span class="abpg-legend-pill">
                            <span style="background:${pcolors[p]||'#888'};width:8px;height:8px;border-radius:50%;display:inline-block"></span>
                            ${p}
                        </span>`).join("")}
                </div>
                <div class="abpg-legend-prog">
                    <span class="abpg-legend-stat">${done} / ${total} done</span>
                    <div class="abpg-legend-bar">
                        <div class="abpg-legend-fill" style="width:${pct}%"></div>
                    </div>
                    <span class="abpg-legend-pct">${pct}%</span>
                </div>
            </div>
        `;
    }

    // ── New Task Dialog ───────────────────────────────────────────────────────
    new_task_dialog() {
        if (!this.project) { frappe.show_alert({ message: "Select a project first", indicator: "orange" }); return; }
        const d = new frappe.ui.Dialog({
            title: __("New Task"),
            fields: [
                { label:"Title",    fieldname:"title",    fieldtype:"Data", reqd:1 },
                { label:"Priority", fieldname:"priority", fieldtype:"Select", options:"Low\nMedium\nHigh\nUrgent\nCritical", default:"Medium" },
                { fieldtype:"Column Break" },
                { label:"Start Date", fieldname:"expected_start_date", fieldtype:"Date" },
                { label:"Due Date",   fieldname:"due_date",            fieldtype:"Date" },
            ],
            primary_action_label: __("Create"),
            primary_action: v => {
                d.disable_primary_action();
                frappe.client.insert({ doc: { doctype:"ABP Task", project: this.project, ...v } })
                    .then(() => { frappe.show_alert({ message:"Task created!", indicator:"green" }); d.hide(); this.load(this.project); })
                    .catch(() => d.enable_primary_action());
            },
        });
        d.show();
    }

    // ── Helpers ───────────────────────────────────────────────────────────────
    parse_date(s) {
        if (!s) return null;
        const d = new Date(s);
        d.setHours(0, 0, 0, 0);
        return d;
    }

    add_days(d, n) {
        const r = new Date(d);
        r.setDate(r.getDate() + n);
        return r;
    }

    start_of_week(d) {
        const r = new Date(d);
        r.setDate(r.getDate() - r.getDay() + 1);
        return r;
    }

    end_of_week(d) {
        return this.add_days(this.start_of_week(d), 6);
    }

    date_to_x(date, CW) {
        const diffMs   = date - this.range_start;
        const diffDays = diffMs / 86400000;
        if (this.view === "D") return Math.round(diffDays * CW);
        if (this.view === "W") return Math.round((diffDays / 7) * CW);
        if (this.view === "M") {
            const months = (date.getFullYear() - this.range_start.getFullYear()) * 12
                         + (date.getMonth() - this.range_start.getMonth())
                         + date.getDate() / new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
            return Math.round(months * CW);
        }
        const quarters = ((date.getFullYear() - this.range_start.getFullYear()) * 12
                        + (date.getMonth() - this.range_start.getMonth())) / 3;
        return Math.round(quarters * CW);
    }

    same_period(colDate, today) {
        if (this.view === "D") return this.fmt(colDate, "YYYY-MM-DD") === this.fmt(today, "YYYY-MM-DD");
        if (this.view === "W") return this.start_of_week(colDate).getTime() === this.start_of_week(today).getTime();
        if (this.view === "M") return colDate.getMonth() === today.getMonth() && colDate.getFullYear() === today.getFullYear();
        return Math.floor(colDate.getMonth() / 3) === Math.floor(today.getMonth() / 3) && colDate.getFullYear() === today.getFullYear();
    }

    fmt(d, pattern) {
        const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        if (pattern === "YYYY-MM-DD") return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
        if (pattern === "MMM d")      return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
        if (pattern === "dd")         return String(d.getDate());
        if (pattern === "MMM")        return MONTHS[d.getMonth()];
        return d.toLocaleDateString();
    }

    round_rect(ctx, x, y, w, h, r, fillColor, strokeColor) {
        ctx.beginPath();
        this.round_rect_path(ctx, x, y, w, h, r);
        if (fillColor) { ctx.fillStyle = fillColor; ctx.fill(); }
        if (strokeColor) { ctx.strokeStyle = strokeColor; ctx.lineWidth = 1.2; ctx.stroke(); }
    }

    round_rect_path(ctx, x, y, w, h, r) {
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.arcTo(x + w, y, x + w, y + r, r);
        ctx.lineTo(x + w, y + h - r);
        ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
        ctx.lineTo(x + r, y + h);
        ctx.arcTo(x, y + h, x, y + h - r, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();
    }

    esc(s) { return (s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
    set_loading(v) { document.getElementById("abpg-loading").style.display = v ? "flex" : "none"; }
}

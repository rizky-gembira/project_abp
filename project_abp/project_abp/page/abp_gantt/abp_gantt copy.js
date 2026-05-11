// ── ABP Gantt Chart Page ─────────────────────────────────────────────────────
// Uses frappe-gantt (MIT) loaded from CDN

frappe.pages["abp-gantt"].on_page_load = function (wrapper) {
    var page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Project Gantt",
        single_column: true,
    });

    // Load frappe-gantt CSS + JS from CDN then init
    frappe.require([
        "https://cdn.jsdelivr.net/npm/frappe-gantt@0.6.1/dist/frappe-gantt.min.css",
        "https://cdn.jsdelivr.net/npm/frappe-gantt@0.6.1/dist/frappe-gantt.min.js",
    ], function () {
        frappe.abp_gantt_page = new ABPGanttPage(page, wrapper);
    });
};

class ABPGanttPage {
    constructor(page, wrapper) {
        this.page = page;
        this.wrapper = wrapper;
        this.$content = $(wrapper).find(".page-content");
        this.gantt = null;
        this.current_project = null;
        this.view_mode = "Week";

        this.setup_toolbar();
        this.render_skeleton();
        this.load_first_project();
    }

    // ── Toolbar ──────────────────────────────────────────────────────────────
    setup_toolbar() {
        this.project_field = this.page.add_field({
            label: "Project",
            fieldtype: "Link",
            fieldname: "project",
            options: "ABP Project",
            change: () => {
                const val = this.project_field.get_value();
                if (val) this.load_gantt(val);
            },
        });

        // View mode buttons
        ["Day", "Week", "Month", "Quarter Day"].forEach(mode => {
            this.page.add_button(__(mode), () => {
                this.view_mode = mode;
                if (this.gantt) this.gantt.change_view_mode(mode);
                this.page.set_title(`${this.current_project} — Gantt (${mode})`);
            });
        });

        this.page.add_button(__("↔ Fit"), () => {
            if (this.gantt) this.gantt.change_view_mode("Week");
        });

        this.page.add_button(__("⟳ Refresh"), () => {
            if (this.current_project) this.load_gantt(this.current_project);
        });
    }

    // ── Initial skeleton ─────────────────────────────────────────────────────
    render_skeleton() {
        this.$content.html(`
            <div id="abp-gantt-wrapper" style="padding:16px 0">
                <div id="abp-gantt-legend" class="abp-gantt-legend"></div>
                <div id="abp-gantt-container" style="overflow-x:auto; min-height:300px">
                    <div class="text-center text-muted" style="padding:80px">
                        <div class="spinner-border text-primary" role="status"></div>
                        <p class="mt-3">Loading Gantt...</p>
                    </div>
                </div>
                <div id="abp-gantt-tooltip" class="abp-gantt-custom-tooltip" style="display:none"></div>
            </div>
        `);
    }

    // ── Load first project automatically ─────────────────────────────────────
    load_first_project() {
        frappe.call({
            method: "frappe.client.get_list",
            args: {
                doctype: "ABP Project",
                filters: { status: ["not in", ["Cancelled"]] },
                fields: ["name"],
                limit: 1,
            },
            callback: r => {
                if (r.message && r.message.length) {
                    const proj = r.message[0].name;
                    this.project_field.set_value(proj);
                    this.load_gantt(proj);
                } else {
                    this.$content.html(
                        `<div class="text-center text-muted" style="padding:80px">
                            <p>No projects found. <a href="/app/abp-project/new-abp-project-1">Create one</a></p>
                        </div>`
                    );
                }
            },
        });
    }

    // ── Fetch data + render ───────────────────────────────────────────────────
    load_gantt(project) {
        this.current_project = project;
        this.page.set_title(`${project} — Gantt`);

        $("#abp-gantt-container").html(`
            <div class="text-center text-muted" style="padding:60px">
                <div class="spinner-border text-primary" role="status"></div>
            </div>
        `);

        frappe.call({
            method: "project_abp.project_abp.page.abp_gantt.abp_gantt.get_gantt_data",
            args: { project },
            callback: r => {
                if (!r.message || !r.message.length) {
                    $("#abp-gantt-container").html(
                        `<div class="text-center text-muted" style="padding:60px">
                            <p>No tasks with dates found. Add <strong>Due Date</strong> to tasks to display them.</p>
                        </div>`
                    );
                    return;
                }
                this.render_gantt(r.message);
            },
        });
    }

    // ── Render frappe-gantt ───────────────────────────────────────────────────
    render_gantt(tasks) {
        // frappe-gantt expects { id, name, start, end, progress, dependencies }
        const gantt_tasks = tasks.map(t => ({
            id: t.id,
            name: `${this._type_icon(t.task_type)} ${t.name}`,
            start: t.start,
            end: t.end,
            progress: t.progress,
            dependencies: t.dependencies || "",
            custom_class: `abp-bar-${(t.priority || "medium").toLowerCase()}`,
            _meta: t,
        }));

        $("#abp-gantt-container").html('<svg id="abp-gantt-svg"></svg>');

        this.gantt = new Gantt("#abp-gantt-svg", gantt_tasks, {
            view_mode: this.view_mode,
            date_format: "YYYY-MM-DD",
            column_width: 40,
            bar_height: 28,
            padding: 14,
            language: "en",

            on_click: task => {
                frappe.set_route("Form", "ABP Task", task.id);
            },

            on_date_change: (task, start, end) => {
                frappe.db.set_value("ABP Task", task.id, {
                    due_date: frappe.datetime.obj_to_str(end).split(" ")[0],
                }).then(() => {
                    frappe.show_alert({ message: `${task.id} updated`, indicator: "green" });
                });
            },

            on_progress_change: (task, progress) => {
                // Map progress back to status
                let status = "Open";
                if (progress >= 100) status = "Done";
                else if (progress >= 70) status = "In Review";
                else if (progress >= 10) status = "In Progress";
                frappe.db.set_value("ABP Task", task.id, { status });
            },

            on_view_change: mode => {
                this.view_mode = mode;
            },

            custom_popup_html: task => {
                const m = task._meta || {};
                return `
                    <div class="abp-gantt-popup">
                        <h6>${frappe.utils.escape_html(task.name)}</h6>
                        <p class="mb-1">
                            <strong>Status:</strong> ${m.status || "-"}<br/>
                            <strong>Priority:</strong> ${m.priority || "-"}<br/>
                            <strong>Assigned:</strong> ${m.assigned_to || "Unassigned"}<br/>
                            <strong>Sprint:</strong> ${m.sprint || "-"}<br/>
                            <strong>Progress:</strong> ${task.progress}%
                        </p>
                        <p class="text-muted mb-0" style="font-size:11px">
                            ${task.start} → ${task.end}
                        </p>
                        <a href="/app/abp-task/${task.id}" class="btn btn-xs btn-primary mt-2">
                            Open Task
                        </a>
                    </div>`;
            },
        });

        this.render_legend(tasks);
    }

    // ── Priority legend ───────────────────────────────────────────────────────
    render_legend(tasks) {
        const priorities = [...new Set(tasks.map(t => t.priority).filter(Boolean))];
        const color_map = {
            Critical: "#dc3545", Urgent: "#fd7e14", High: "#ffc107",
            Medium: "#17a2b8", Low: "#6c757d", Lowest: "#adb5bd",
        };

        const items = priorities.map(p => `
            <span class="abp-legend-item">
                <span class="abp-legend-dot" style="background:${color_map[p] || "#aaa"}"></span>
                ${p}
            </span>
        `).join("");

        const done_count = tasks.filter(t => t.status === "Done").length;
        const total = tasks.length;
        const pct = total ? Math.round(done_count / total * 100) : 0;

        $("#abp-gantt-legend").html(`
            <div class="abp-gantt-legend-bar">
                <div class="abp-legend-items">${items}</div>
                <div class="abp-gantt-progress-summary">
                    <div class="abp-gantt-progress-bar-wrap">
                        <div class="abp-gantt-progress-fill" style="width:${pct}%"></div>
                    </div>
                    <span class="abp-gantt-pct">${done_count}/${total} tasks done (${pct}%)</span>
                </div>
            </div>
        `);
    }

    _type_icon(type) {
        const map = { Bug: "🐛", Story: "📖", Epic: "⚡", Improvement: "✨", Task: "✅" };
        return map[type] || "✅";
    }
}

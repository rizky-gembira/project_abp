// ── ABP List View v2.1 — with Department + Fiscal Year filter ────────────────

frappe.pages["abp-list"].on_page_load = function (wrapper) {
    const page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Project List",
        single_column: true,
    });
    frappe.abp_list = new ABPListView(page, wrapper);
};

class ABPListView {
    constructor(page, wrapper) {
        this.page           = page;
        this.wrapper        = wrapper;
        this.$el            = $(wrapper).find(".page-content");
        this.data           = null;
        this.collapsed      = new Set();
        this.active_filters = { department:"", fiscal_year:"", project:"" };
        // extra task-level filters
        this.task_filters   = { status:"", priority:"", search:"" };

        this.setup_toolbar();
        this.render_shell();
    }

    setup_toolbar() {
        this.search_f = this.page.add_field({
            label:"Search", fieldtype:"Data", fieldname:"search", placeholder:"Search tasks…",
            change: frappe.utils.debounce(() => { this.task_filters.search = this.search_f.get_value(); this.load_data(); }, 380),
        });
        this.status_f = this.page.add_field({
            label:"Status", fieldtype:"Select", fieldname:"status",
            options:"\nOpen\nIn Progress\nIn Review\nDone\nCancelled",
            change: () => { this.task_filters.status = this.status_f.get_value(); this.load_data(); },
        });
        this.priority_f = this.page.add_field({
            label:"Priority", fieldtype:"Select", fieldname:"priority",
            options:"\nLowest\nLow\nMedium\nHigh\nUrgent\nCritical",
            change: () => { this.task_filters.priority = this.priority_f.get_value(); this.load_data(); },
        });
        this.page.add_button(__("Clear"), () => {
            this.task_filters = {status:"",priority:"",search:""};
            [this.search_f, this.status_f, this.priority_f].forEach(f=>f.set_value(""));
            this.load_data();
        });
        this.page.add_button(__("+ Task"), () => this.show_new_task());
    }

    render_shell() {
        this.$el.html(`
            <div class="ablv-root">
                <!-- Shared filter bar (dept + fy + project) -->
                <div id="ablv-filterbar"></div>

                <!-- Summary -->
                <div class="ablv-topbar" id="ablv-topbar"></div>

                <!-- Table -->
                <div class="ablv-table-wrap" id="ablv-table-wrap">
                    <div class="ablv-loading" id="ablv-loading">
                        <div class="ablv-spinner"></div><span>Loading…</span>
                    </div>
                </div>
            </div>
        `);
        this.init_filter_bar();
    }

    init_filter_bar() {
        this.filter_bar = new ABPFilterBar({ show_project: true });
        this.filter_bar.on_change = (filters) => {
            this.active_filters = filters;
            this.load_data();
        };
        this.filter_bar.mount(document.getElementById("ablv-filterbar"));
    }

    load_data() {
        const l = document.getElementById("ablv-loading");
        if (l) l.style.display = "flex";

        const f  = this.active_filters;
        const tf = this.task_filters;

        frappe.call({
            method: "project_abp.project_abp.page.abp_filters.abp_filters.get_list_data",
            args: {
                project:     f.project     || null,
                department:  f.department  || null,
                fiscal_year: f.fiscal_year || null,
                status:      tf.status     || null,
                priority:    tf.priority   || null,
                search:      tf.search     || null,
            },
            callback: r => {
                if (r.message) { this.data = r.message; this.render(); }
            },
        });
    }

    render() {
        const { projects, total_tasks } = this.data;
        const f   = this.active_filters;
        const sub = [f.department, f.fiscal_year].filter(Boolean).join(" · ");
        this.page.set_title("Project List" + (sub ? ` — ${sub}` : "") + ` (${total_tasks} tasks)`);

        // Summary
        const allDone = projects.reduce((s,p)=>s+p.done_tasks, 0);
        const pct     = total_tasks ? Math.round(allDone/total_tasks*100) : 0;
        document.getElementById("ablv-topbar").innerHTML = `
            <div class="ablv-summary">
                <div class="ablv-sum-item"><span class="ablv-sum-num">${projects.length}</span><span class="ablv-sum-lbl">Projects</span></div>
                <div class="ablv-sum-divider"></div>
                <div class="ablv-sum-item"><span class="ablv-sum-num">${total_tasks}</span><span class="ablv-sum-lbl">Tasks</span></div>
                <div class="ablv-sum-divider"></div>
                <div class="ablv-sum-item"><span class="ablv-sum-num">${allDone}</span><span class="ablv-sum-lbl">Done</span></div>
                <div class="ablv-sum-divider"></div>
                <div class="ablv-sum-prog-wrap">
                    <div class="ablv-sum-prog-track"><div class="ablv-sum-prog-fill" style="width:${pct}%"></div></div>
                    <span class="ablv-sum-pct">${pct}% complete</span>
                </div>
            </div>`;

        const wrap = document.getElementById("ablv-table-wrap");
        if (!projects.length) {
            wrap.innerHTML = `<div class="ablv-empty"><div class="ablv-empty-icon">🔍</div><p>No tasks found. Try adjusting filters.</p></div>`;
            return;
        }

        wrap.innerHTML = "";
        const table = document.createElement("table");
        table.className = "ablv-table";
        table.innerHTML = `
            <thead><tr class="ablv-thead-row">
                <th class="ablv-th ablv-col-name">Task</th>
                <th class="ablv-th ablv-col-type">Type</th>
                <th class="ablv-th ablv-col-status">Status</th>
                <th class="ablv-th ablv-col-prio">Priority</th>
                <th class="ablv-th ablv-col-assign">Assignee</th>
                <th class="ablv-th ablv-col-sprint">Sprint</th>
                <th class="ablv-th ablv-col-due">Due</th>
                <th class="ablv-th ablv-col-prog">Progress</th>
                <th class="ablv-th ablv-col-pts">Pts</th>
                <th class="ablv-th ablv-col-action"></th>
            </tr></thead>`;
        const tbody = document.createElement("tbody");
        table.appendChild(tbody);

        projects.forEach(proj => {
            const isOpen = !this.collapsed.has(proj.project);
            tbody.appendChild(this.make_project_row(proj, isOpen));
            if (isOpen) {
                if (!proj.tasks.length) { tbody.appendChild(this.make_empty_row(proj.project)); }
                else {
                    proj.tasks.forEach((t,i) => tbody.appendChild(this.make_task_row(t, i)));
                    tbody.appendChild(this.make_addrow(proj.project));
                }
            }
        });

        wrap.appendChild(table);
        this.bind_events(table);
    }

    make_project_row(proj, isOpen) {
        const SC={Open:"#64748b","In Progress":"#f97316","On Hold":"#a855f7",Completed:"#22c55e",Cancelled:"#ef4444"};
        const sc  = SC[proj.status]||"#64748b";
        const pct = proj.progress;
        const col = pct===100?"#22c55e":pct>50?"#3b82f6":"#f97316";
        const deptTag = proj.department
            ? `<span class="ablv-dept-tag">🏢 ${this.esc(proj.department)}</span>` : "";

        const tr = document.createElement("tr");
        tr.className = "ablv-proj-row"; tr.dataset.project = proj.project;
        tr.innerHTML = `<td class="ablv-proj-td" colspan="10"><div class="ablv-proj-inner">
            <button class="ablv-chevron ${isOpen?"ablv-open":""}" data-project="${proj.project}">
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M2.5 4.5L6 8L9.5 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
            </button>
            <span class="ablv-proj-folder">📁</span>
            <a class="ablv-proj-title" href="#" onclick="frappe.set_route('Form','ABP Project','${proj.project}');return false">
                ${this.esc(proj.project_name)}
            </a>
            <span class="ablv-proj-badge" style="background:${sc}18;color:${sc};border:1px solid ${sc}30">${proj.status}</span>
            ${deptTag}
            <div class="ablv-proj-prog-wrap">
                <div class="ablv-proj-prog-track">
                    <div class="ablv-proj-prog-fill" style="width:${pct}%;background:${col}"></div>
                </div>
                <span class="ablv-proj-pct">${proj.done_tasks}/${proj.total_tasks}</span>
            </div>
            <button class="ablv-add-task-btn" data-project="${proj.project}">
                <svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 1v10M1 6h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                Add task
            </button>
        </div></td>`;
        return tr;
    }

    make_task_row(t, idx) {
        const PC={Critical:"#ef4444",Urgent:"#f97316",High:"#eab308",Medium:"#3b82f6",Low:"#64748b",Lowest:"#94a3b8"};
        const SC={Open:"#64748b","In Progress":"#f97316","In Review":"#8b5cf6",Done:"#22c55e",Cancelled:"#ef4444"};
        const TI={Bug:"🐛",Story:"📖",Epic:"⚡",Improvement:"✨",Task:"✅"};
        const pc=PC[t.priority]||"#64748b", sc=SC[t.status]||"#64748b", ic=TI[t.task_type]||"✅";
        const overdue = t.due_date && new Date(t.due_date)<new Date() && t.status!=="Done";
        const dueStr  = t.due_date ? frappe.datetime.str_to_user(t.due_date) : "";
        let prog = t.status==="Done"?100:t.status==="In Review"?70:t.status==="In Progress"?40:0;
        if (t.estimated_hours>0&&t.actual_hours>0) prog=Math.min(100,Math.round(t.actual_hours/t.estimated_hours*100));
        const progC = prog===100?"#22c55e":"#3b82f6";
        const assigneeHtml = t.assigned_to
            ? `<div class="ablv-avatar" title="${this.esc(t.assigned_to)}">${t.assigned_to.charAt(0).toUpperCase()}</div><span class="ablv-assign-name">${this.esc(t.assigned_to.split("@")[0])}</span>`
            : `<span class="ablv-muted">—</span>`;
        const sprintHtml = t.sprint ? `<span class="ablv-sprint-tag">${this.esc(t.sprint)}</span>` : `<span class="ablv-muted">—</span>`;

        const tr=document.createElement("tr");
        tr.className="ablv-task-row"+(idx%2===0?"":" ablv-row-alt");
        tr.dataset.task=t.name;
        tr.innerHTML=`
            <td class="ablv-td ablv-col-name"><div class="ablv-name-cell">
                <span class="ablv-prio-stripe" style="background:${pc}"></span>
                <span class="ablv-type-icon">${ic}</span>
                <span class="ablv-task-name" title="${this.esc(t.title)}">${this.esc(t.title)}</span>
                <span class="ablv-task-id">${t.name}</span>
            </div></td>
            <td class="ablv-td ablv-col-type"><span class="ablv-type-tag">${t.task_type||"Task"}</span></td>
            <td class="ablv-td ablv-col-status">
                <span class="ablv-status-tag" style="background:${sc}15;color:${sc};border-color:${sc}35"
                      data-field="status" data-task="${t.name}">
                    <span class="ablv-status-dot" style="background:${sc}"></span>${t.status}
                </span>
            </td>
            <td class="ablv-td ablv-col-prio">
                <span class="ablv-prio-tag" style="color:${pc}" data-field="priority" data-task="${t.name}">
                    <span class="ablv-prio-dot" style="background:${pc}"></span>${t.priority||"—"}
                </span>
            </td>
            <td class="ablv-td ablv-col-assign"><div class="ablv-assign-cell">${assigneeHtml}</div></td>
            <td class="ablv-td ablv-col-sprint">${sprintHtml}</td>
            <td class="ablv-td ablv-col-due">
                ${dueStr?`<span class="${overdue?"ablv-overdue":"ablv-due"}">${overdue?"⚠ ":""}${dueStr}</span>`:`<span class="ablv-muted">—</span>`}
            </td>
            <td class="ablv-td ablv-col-prog">
                <div class="ablv-prog-row">
                    <div class="ablv-prog-track"><div class="ablv-prog-fill" style="width:${prog}%;background:${progC}"></div></div>
                    <span class="ablv-prog-num">${prog}%</span>
                </div>
            </td>
            <td class="ablv-td ablv-col-pts">
                ${t.story_points?`<span class="ablv-pts">${t.story_points}</span>`:`<span class="ablv-muted">—</span>`}
            </td>
            <td class="ablv-td ablv-col-action">
                <button class="ablv-open-btn" data-task="${t.name}" title="Open">
                    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                        <path d="M2 11L11 2M11 2H6M11 2V7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                    </svg>
                </button>
            </td>`;
        return tr;
    }

    make_empty_row(project) {
        const tr=document.createElement("tr");
        tr.innerHTML=`<td colspan="10" class="ablv-empty-row">No tasks yet — <button class="ablv-add-task-btn" style="background:none;border:none;color:#3b82f6;cursor:pointer;font-size:12px" data-project="${project}">add one</button></td>`;
        return tr;
    }

    make_addrow(project) {
        const tr=document.createElement("tr"); tr.className="ablv-addrow";
        tr.innerHTML=`<td colspan="10"><button class="ablv-addrow-btn ablv-add-task-btn" data-project="${project}">
            <svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 1v10M1 6h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
            Add task
        </button></td>`;
        return tr;
    }

    bind_events(table) {
        table.addEventListener("click", e => {
            const chevron = e.target.closest(".ablv-chevron");
            if (chevron) {
                const p=chevron.dataset.project;
                this.collapsed.has(p)?this.collapsed.delete(p):this.collapsed.add(p);
                this.render(); return;
            }
            const openBtn=e.target.closest(".ablv-open-btn");
            if (openBtn) { frappe.set_route("Form","ABP Task",openBtn.dataset.task); return; }
            const taskRow=e.target.closest(".ablv-task-row");
            if (taskRow&&!e.target.closest("[data-field],.ablv-open-btn")) {
                frappe.set_route("Form","ABP Task",taskRow.dataset.task); return;
            }
            const addBtn=e.target.closest(".ablv-add-task-btn");
            if (addBtn) { this.show_new_task(addBtn.dataset.project); return; }
        });
        table.addEventListener("click", e => {
            const el=e.target.closest("[data-field]");
            if (!el) return;
            e.stopPropagation();
            this.show_inline_pop(el, el.dataset.field, el.dataset.task);
        });
    }

    show_inline_pop(anchor, field, taskName) {
        document.querySelectorAll(".ablv-pop").forEach(p=>p.remove());
        const opts=field==="status"
            ?["Open","In Progress","In Review","Done","Cancelled"]
            :["Lowest","Low","Medium","High","Urgent","Critical"];
        const SC={Open:"#64748b","In Progress":"#f97316","In Review":"#8b5cf6",Done:"#22c55e",Cancelled:"#ef4444"};
        const PC={Critical:"#ef4444",Urgent:"#f97316",High:"#eab308",Medium:"#3b82f6",Low:"#64748b",Lowest:"#94a3b8"};

        const pop=document.createElement("div");
        pop.className="ablv-pop";
        pop.innerHTML=opts.map(o=>{
            const c=field==="status"?(SC[o]||"#888"):(PC[o]||"#888");
            return `<div class="ablv-pop-item" data-val="${o}"><span class="ablv-pop-dot" style="background:${c}"></span>${o}</div>`;
        }).join("");
        document.body.appendChild(pop);
        const rect=anchor.getBoundingClientRect();
        pop.style.cssText=`top:${rect.bottom+window.scrollY+4}px;left:${rect.left+window.scrollX}px`;
        pop.addEventListener("click",e=>{
            const item=e.target.closest(".ablv-pop-item");
            if (!item) return;
            frappe.db.set_value("ABP Task",taskName,{[field]:item.dataset.val}).then(()=>{
                frappe.show_alert({message:`${field} updated`,indicator:"green"});
                pop.remove(); this.load_data();
            });
        });
        setTimeout(()=>document.addEventListener("click",()=>pop.remove(),{once:true}),10);
    }

    show_new_task(project=null) {
        const d=new frappe.ui.Dialog({
            title:__("New Task"),
            fields:[
                {label:"Title",     fieldname:"title",     fieldtype:"Data",   reqd:1},
                {label:"Project",   fieldname:"project",   fieldtype:"Link",   options:"ABP Project", reqd:1,
                 default:project||this.active_filters.project||""},
                {fieldtype:"Column Break"},
                {label:"Type",      fieldname:"task_type", fieldtype:"Select", options:"Task\nBug\nStory\nEpic\nImprovement", default:"Task"},
                {label:"Priority",  fieldname:"priority",  fieldtype:"Select", options:"Lowest\nLow\nMedium\nHigh\nUrgent\nCritical", default:"Medium"},
                {fieldtype:"Section Break"},
                {label:"Assigned To",fieldname:"assigned_to",fieldtype:"Link", options:"User"},
                {label:"Due Date",   fieldname:"due_date",   fieldtype:"Date"},
            ],
            primary_action_label:__("Create"),
            primary_action:v=>{
                d.disable_primary_action();
                frappe.call({method:"frappe.client.insert",args:{doc:{doctype:"ABP Task",...v}},
                    callback:r=>{ if(r.message){frappe.show_alert({message:"Task created!",indicator:"green"});d.hide();this.load_data();}
                        else d.enable_primary_action(); },
                    error:()=>d.enable_primary_action() });
            },
        });
        d.show();
    }

    esc(s){return(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
}
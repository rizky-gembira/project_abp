// ── ABP Board v2.1 — with Department + Fiscal Year filter ────────────────────

frappe.pages["abp-board"].on_page_load = function (wrapper) {
    const page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Project Board",
        single_column: true,
    });
    frappe.abp_board = new ABPBoard(page, wrapper);
};

class ABPBoard {
    constructor(page, wrapper) {
        this.page           = page;
        this.wrapper        = wrapper;
        this.$content       = $(wrapper).find(".page-content");
        this.board_data     = null;
        this.active_filters = { department:"", fiscal_year:"", project:"" };
        this._saving        = false;
        this._events_bound  = false;

        this.setup_toolbar();
        this.render_shell();
    }

    setup_toolbar() {
        this.page.add_button(__("New Task"),   () => this.show_new_task_dialog());
        this.page.add_button(__("New Sprint"), () => this.show_new_sprint_dialog());
        this.page.add_button(__("⟳ Refresh"),  () => this.load_board());
    }

    render_shell() {
        this.$content.html(`
            <div>
                <!-- Filter bar -->
                <div id="abpb-filterbar"></div>

                <!-- Board area -->
                <div id="abpb-area">
                    <div class="abp-loading text-center" style="padding:60px">
                        <div class="spinner-border text-primary"></div>
                        <p class="mt-3 text-muted">Loading board...</p>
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
            this.load_board();
        };
        this.filter_bar.mount(document.getElementById("abpb-filterbar"));
        // Initial load after filter bar mounts (filter bar calls on_change on first load)
    }

    load_board() {
        this._events_bound = false;
        const $area = $("#abpb-area");
        $area.html(`<div class="abp-loading text-center" style="padding:60px">
            <div class="spinner-border text-primary"></div>
            <p class="mt-3 text-muted">Loading board...</p>
        </div>`);

        const f = this.active_filters;
        frappe.call({
            method: "project_abp.project_abp.page.abp_filters.abp_filters.get_board_data",
            args: {
                project:     f.project     || null,
                department:  f.department  || null,
                fiscal_year: f.fiscal_year || null,
            },
            callback: r => {
                if (r.message) {
                    this.board_data = r.message;
                    this.render_board(r.message);
                }
            },
        });
    }

    render_board(data) {
        const { columns, projects } = data;

        // Build title
        const f   = this.active_filters;
        const sub = [f.department, f.fiscal_year, f.project].filter(Boolean).join(" · ");
        this.page.set_title("Project Board" + (sub ? ` — ${sub}` : ""));

        if (!columns.length) {
            $("#abpb-area").html(`<div class="abp-empty-state text-center" style="padding:80px">
                <p class="text-muted">No tasks found for the selected filters.</p>
            </div>`);
            return;
        }

        // Project badges strip
        const projBadges = projects.map(p => `
            <span class="abp-proj-badge" style="cursor:pointer"
                  onclick="frappe.set_route('Form','ABP Project','${p.name}')">
                📁 ${frappe.utils.escape_html(p.project_name)}
            </span>`).join("");

        const $board = $(`
            <div class="abp-board-wrapper">
                ${projects.length > 1 ? `<div class="abp-proj-strip">${projBadges}</div>` : ""}
                <div class="abp-kanban-board" id="abpb-kanban"></div>
            </div>
        `);

        $("#abpb-area").empty().append($board);
        const $kanban = $("#abpb-kanban");
        columns.sort((a,b)=>a.order-b.order).forEach(col => $kanban.append(this.render_column(col)));

        if (!this._events_bound) { this.init_drag_drop(); this._events_bound = true; }
    }

    render_column(col) {
        const taskCards = (col.tasks||[]).map(t=>this.render_task_card(t)).join("");
        return `
        <div class="abp-column" data-column="${frappe.utils.escape_html(col.column_name)}">
            <div class="abp-column-header" style="border-top:3px solid ${col.color||"#007bff"}">
                <span class="abp-column-title">${frappe.utils.escape_html(col.column_name)}</span>
                <span class="abp-column-count badge">${(col.tasks||[]).length}</span>
                <button class="abp-add-task-btn btn btn-xs" data-column="${frappe.utils.escape_html(col.column_name)}">
                    <i class="fa fa-plus"></i>
                </button>
            </div>
            <div class="abp-task-list" data-column="${frappe.utils.escape_html(col.column_name)}">
                ${taskCards}
                <div class="abp-quick-add" data-column="${frappe.utils.escape_html(col.column_name)}" style="display:none">
                    <input class="form-control abp-quick-input" placeholder="Task title..."/>
                    <div class="abp-quick-actions">
                        <button class="btn btn-primary btn-xs abp-quick-save">Add</button>
                        <button class="btn btn-default btn-xs abp-quick-cancel">Cancel</button>
                    </div>
                </div>
            </div>
        </div>`;
    }

    render_task_card(task) {
        const PC={Critical:"#dc3545",Urgent:"#fd7e14",High:"#ffc107",Medium:"#17a2b8",Low:"#6c757d",Lowest:"#adb5bd"};
        const TI={Bug:"🐛",Story:"📖",Epic:"⚡",Improvement:"✨",Task:"✅"};
        const pc   = PC[task.priority] || "#6c757d";
        const icon = TI[task.task_type] || "✅";
        const due  = task.due_date
            ? `<span class="abp-due-date ${new Date(task.due_date)<new Date()&&task.status!=='Done'?"abp-overdue":""}">📅 ${frappe.datetime.str_to_user(task.due_date)}</span>`
            : "";
        const assignee = task.assigned_to
            ? `<span class="abp-avatar" title="${frappe.utils.escape_html(task.assigned_to)}">${task.assigned_to.charAt(0).toUpperCase()}</span>` : "";
        const pts = task.story_points ? `<span class="abp-points">${task.story_points}pt</span>` : "";
        const proj = this.board_data.project_names.length > 1
            ? `<span class="abp-card-proj">${frappe.utils.escape_html(task.project)}</span>` : "";

        return `
        <div class="abp-task-card" data-task="${task.name}" data-column="${frappe.utils.escape_html(task.column)}" draggable="true">
            <div class="abp-task-priority-bar" style="background:${pc}"></div>
            <div class="abp-task-body">
                <div class="abp-task-meta-top">
                    <span class="abp-task-type">${icon} ${task.task_type||"Task"}</span>
                    <span class="abp-task-id text-muted">${task.name}</span>
                </div>
                <div class="abp-task-title">${frappe.utils.escape_html(task.title)}</div>
                ${proj}
                <div class="abp-task-footer">
                    ${due}
                    <div class="abp-task-right">${pts}${assignee}</div>
                </div>
            </div>
        </div>`;
    }

    init_drag_drop() {
        const $board = $("#abpb-area");
        let draggedTask = null;

        $board.on("dragstart.abpboard", ".abp-task-card", function(e) {
            draggedTask = this; $(this).addClass("abp-dragging");
            e.originalEvent.dataTransfer.effectAllowed = "move";
            e.originalEvent.dataTransfer.setData("text/plain", $(this).data("task"));
        });
        $board.on("dragend.abpboard", ".abp-task-card", function() {
            $(this).removeClass("abp-dragging");
            $board.find(".abp-task-list").removeClass("abp-drag-over");
            draggedTask = null;
        });
        $board.on("dragover.abpboard", ".abp-task-list", function(e) {
            e.preventDefault(); $(this).addClass("abp-drag-over");
        });
        $board.on("dragleave.abpboard", ".abp-task-list", function() {
            $(this).removeClass("abp-drag-over");
        });
        $board.on("drop.abpboard", ".abp-task-list", (e) => {
            e.preventDefault();
            const $list     = $(e.currentTarget);
            $list.removeClass("abp-drag-over");
            const task_name = e.originalEvent.dataTransfer.getData("text/plain");
            const new_column= $list.data("column");
            if (!task_name || !new_column) return;
            if (draggedTask) { $list.prepend(draggedTask); $(draggedTask).attr("data-column", new_column); }
            frappe.call({
                method: "project_abp.project_abp.doctype.abp_project.abp_project.move_task",
                args: { task_name, new_column, new_order: $list.find(".abp-task-card").length },
                callback: r => { if (!r.message?.success) this.load_board(); },
            });
        });
        $board.on("click.abpboard", ".abp-task-card", function(e) {
            if ($(e.target).closest("button,input,.abp-quick-add").length) return;
            const task = $(this).data("task");
            if (task) frappe.set_route("Form","ABP Task",task);
        });
        $board.on("click.abpboard", ".abp-add-task-btn", function(e) {
            e.stopPropagation();
            const col = $(this).data("column");
            $board.find(".abp-quick-add").hide().find("input").val("");
            $board.find(`.abp-quick-add[data-column="${col}"]`).show().find("input").focus();
        });
        $board.on("click.abpboard", ".abp-quick-cancel", function() {
            $(this).closest(".abp-quick-add").hide().find("input").val("");
        });
        $board.on("click.abpboard", ".abp-quick-save", (e) => {
            if (this._saving) return;
            const $qa  = $(e.currentTarget).closest(".abp-quick-add");
            const col  = $qa.data("column");
            const title= $qa.find("input").val().trim();
            if (!title) return;
            this._saving = true;
            $(e.currentTarget).prop("disabled", true);

            // Pick a project — if single project filtered use that, else prompt
            const proj = this.active_filters.project
                || (this.board_data.project_names.length===1 ? this.board_data.project_names[0] : null);

            if (!proj) {
                frappe.show_alert({message:"Please select a single project to add tasks", indicator:"orange"});
                this._saving = false;
                return;
            }

            frappe.call({
                method:"project_abp.project_abp.doctype.abp_task.abp_task.create_quick_task",
                args:{ project: proj, title, column: col },
                callback: r => {
                    this._saving = false;
                    if (r.message) {
                        frappe.show_alert({message:`Task "${title}" created`,indicator:"green"});
                        $qa.hide().find("input").val("");
                        this.load_board();
                    }
                },
                error: () => { this._saving = false; $(e.currentTarget).prop("disabled", false); },
            });
        });
        $board.on("keydown.abpboard", ".abp-quick-input", e => {
            if (e.key==="Enter")  $(e.currentTarget).closest(".abp-quick-add").find(".abp-quick-save").trigger("click");
            if (e.key==="Escape") $(e.currentTarget).closest(".abp-quick-add").hide().find("input").val("");
        });
    }

    show_new_task_dialog() {
        const proj_opts = (this.board_data?.projects||[]).map(p=>p.project_name).join("\n");
        const col_opts  = (this.board_data?.columns||[]).sort((a,b)=>a.order-b.order).map(c=>c.column_name);
        const d = new frappe.ui.Dialog({
            title: __("New Task"),
            fields:[
                {label:"Title",    fieldname:"title",    fieldtype:"Data",   reqd:1},
                {label:"Project",  fieldname:"project",  fieldtype:"Link",   options:"ABP Project", reqd:1,
                 default: this.active_filters.project||(this.board_data?.project_names[0]||"")},
                {label:"Column",   fieldname:"column",   fieldtype:"Select", options:col_opts.join("\n"), default:col_opts[0]||"", reqd:1},
                {fieldtype:"Column Break"},
                {label:"Type",     fieldname:"task_type",fieldtype:"Select", options:"Task\nBug\nStory\nEpic\nImprovement", default:"Task"},
                {label:"Priority", fieldname:"priority", fieldtype:"Select", options:"Lowest\nLow\nMedium\nHigh\nUrgent\nCritical", default:"Medium"},
                {fieldtype:"Section Break"},
                {label:"Assigned To",  fieldname:"assigned_to",  fieldtype:"Link", options:"User"},
                {label:"Due Date",     fieldname:"due_date",     fieldtype:"Date"},
                {label:"Story Points", fieldname:"story_points", fieldtype:"Int"},
            ],
            primary_action_label:__("Create Task"),
            primary_action: v => {
                d.disable_primary_action();
                frappe.call({method:"frappe.client.insert",args:{doc:{doctype:"ABP Task",...v}},
                    callback:r=>{ if(r.message){frappe.show_alert({message:"Task created!",indicator:"green"});d.hide();this.load_board();}
                        else d.enable_primary_action(); },
                    error:()=>d.enable_primary_action() });
            },
        });
        d.show();
    }

    show_new_sprint_dialog() {
        const proj = this.active_filters.project || (this.board_data?.project_names[0]||"");
        const d = new frappe.ui.Dialog({
            title:__("New Sprint"),
            fields:[
                {label:"Sprint Name", fieldname:"sprint_name", fieldtype:"Data",   reqd:1},
                {label:"Project",     fieldname:"project",     fieldtype:"Link",   options:"ABP Project", reqd:1, default:proj},
                {label:"Start Date",  fieldname:"start_date",  fieldtype:"Date",   reqd:1, default:frappe.datetime.get_today()},
                {label:"End Date",    fieldname:"end_date",    fieldtype:"Date",   reqd:1},
                {label:"Sprint Goal", fieldname:"goal",        fieldtype:"Small Text"},
                {label:"Status",      fieldname:"status",      fieldtype:"Select", options:"Planned\nActive", default:"Planned"},
            ],
            primary_action_label:__("Create Sprint"),
            primary_action:v=>{
                d.disable_primary_action();
                frappe.call({method:"frappe.client.insert",args:{doc:{doctype:"ABP Sprint",...v}},
                    callback:r=>{ if(r.message){frappe.show_alert({message:`Sprint "${v.sprint_name}" created!`,indicator:"green"});d.hide();}
                        else d.enable_primary_action(); },
                    error:()=>d.enable_primary_action() });
            },
        });
        d.show();
    }
}
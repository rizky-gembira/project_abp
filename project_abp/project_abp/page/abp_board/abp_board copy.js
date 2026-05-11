frappe.pages["abp-board"].on_page_load = function (wrapper) {
    var page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Project Board",
        single_column: true,
    });

    frappe.abp_board = new ABPBoard(page, wrapper);
};

class ABPBoard {
    constructor(page, wrapper) {
        this.page = page;
        this.wrapper = wrapper;
        this.$container = $(wrapper).find(".page-content");
        this.current_project = null;
        this.board_data = null;

        this.setup_toolbar();
        this.setup_realtime();
        this.load_projects();
    }

    setup_toolbar() {
        // Project selector
        this.project_selector = this.page.add_field({
            label: "Project",
            fieldtype: "Link",
            fieldname: "project",
            options: "ABP Project",
            change: () => {
                const val = this.project_selector.get_value();
                if (val) this.load_board(val);
            },
        });

        // New Task button
        this.page.add_button(__("New Task"), () => this.show_new_task_dialog(), {
            icon: "octicon octicon-plus",
        });

        // Refresh button
        this.page.add_button(__("Refresh"), () => {
            if (this.current_project) this.load_board(this.current_project);
        });
    }

    setup_realtime() {
        frappe.realtime.on("abp_task_updated", (data) => {
            if (data.project === this.current_project) {
                this.load_board(this.current_project);
            }
        });
    }

    load_projects() {
        frappe.call({
            method: "frappe.client.get_list",
            args: {
                doctype: "ABP Project",
                filters: { status: ["not in", ["Completed", "Cancelled"]] },
                fields: ["name", "project_name"],
                limit: 100,
            },
            callback: (r) => {
                if (r.message && r.message.length > 0) {
                    this.load_board(r.message[0].name);
                    this.project_selector.set_value(r.message[0].name);
                } else {
                    this.render_empty_state();
                }
            },
        });
    }

    load_board(project) {
        this.current_project = project;
        this.$container.html(
            `<div class="abp-loading text-center" style="padding:60px">
                <div class="spinner-border text-primary" role="status"></div>
                <p class="mt-3 text-muted">Loading board...</p>
            </div>`
        );

        frappe.call({
            method: "project_abp.project_abp.doctype.abp_project.abp_project.get_project_board_data",
            args: { project },
            callback: (r) => {
                if (r.message) {
                    this.board_data = r.message;
                    this.render_board(r.message);
                }
            },
        });
    }

    render_board(data) {
        this.page.set_title(`${data.project} — Board`);

        const $board = $(`
            <div class="abp-board-wrapper">
                <div class="abp-board-header">
                    <span class="abp-project-title">${frappe.utils.escape_html(data.project)}</span>
                    <span class="abp-badge abp-badge-${data.status.toLowerCase().replace(" ", "-")}">${data.status}</span>
                </div>
                <div class="abp-kanban-board" id="abp-kanban-board"></div>
            </div>
        `);

        this.$container.html($board);
        const $kanban = this.$container.find("#abp-kanban-board");

        data.columns.sort((a, b) => a.order - b.order).forEach((col) => {
            $kanban.append(this.render_column(col));
        });

        this.init_drag_drop();
    }

    render_column(col) {
        const taskCards = (col.tasks || [])
            .map((t) => this.render_task_card(t))
            .join("");

        return `
        <div class="abp-column" data-column="${frappe.utils.escape_html(col.column_name)}">
            <div class="abp-column-header" style="border-top: 3px solid ${col.color || "#007bff"}">
                <span class="abp-column-title">${frappe.utils.escape_html(col.column_name)}</span>
                <span class="abp-column-count badge">${(col.tasks || []).length}</span>
                <button class="abp-add-task-btn btn btn-xs" data-column="${frappe.utils.escape_html(col.column_name)}" title="Add task">
                    <i class="fa fa-plus"></i>
                </button>
            </div>
            <div class="abp-task-list" data-column="${frappe.utils.escape_html(col.column_name)}">
                ${taskCards}
                <div class="abp-quick-add" data-column="${frappe.utils.escape_html(col.column_name)}" style="display:none;">
                    <input class="form-control abp-quick-input" placeholder="Task title..." />
                    <div class="abp-quick-actions">
                        <button class="btn btn-primary btn-xs abp-quick-save">Add</button>
                        <button class="btn btn-default btn-xs abp-quick-cancel">Cancel</button>
                    </div>
                </div>
            </div>
        </div>`;
    }

    render_task_card(task) {
        const priority_colors = {
            Critical: "#dc3545",
            Urgent: "#fd7e14",
            High: "#ffc107",
            Medium: "#17a2b8",
            Low: "#6c757d",
            Lowest: "#adb5bd",
        };
        const type_icons = {
            Bug: "🐛",
            Story: "📖",
            Epic: "⚡",
            Improvement: "✨",
            Task: "✅",
        };

        const priority_color = priority_colors[task.priority] || "#6c757d";
        const type_icon = type_icons[task.task_type] || "✅";
        const due_label = task.due_date
            ? `<span class="abp-due-date ${this.is_overdue(task.due_date) ? "abp-overdue" : ""}">
                📅 ${frappe.datetime.str_to_user(task.due_date)}
               </span>`
            : "";
        const assignee = task.assigned_to
            ? `<span class="abp-avatar" title="${task.assigned_to}">${task.assigned_to.charAt(0).toUpperCase()}</span>`
            : "";
        const points = task.story_points
            ? `<span class="abp-points" title="Story Points">${task.story_points}pt</span>`
            : "";

        return `
        <div class="abp-task-card" 
             data-task="${task.name}" 
             data-column="${frappe.utils.escape_html(task.column)}"
             draggable="true">
            <div class="abp-task-priority-bar" style="background:${priority_color}"></div>
            <div class="abp-task-body">
                <div class="abp-task-meta-top">
                    <span class="abp-task-type">${type_icon} ${task.task_type || "Task"}</span>
                    <span class="abp-task-id text-muted">${task.name}</span>
                </div>
                <div class="abp-task-title">${frappe.utils.escape_html(task.title)}</div>
                <div class="abp-task-footer">
                    ${due_label}
                    <div class="abp-task-right">
                        ${points}
                        ${assignee}
                    </div>
                </div>
            </div>
        </div>`;
    }

    is_overdue(date_str) {
        return frappe.datetime.str_to_obj(date_str) < new Date();
    }

    init_drag_drop() {
        const $board = this.$container;
        let draggedTask = null;

        // Drag start
        $board.on("dragstart", ".abp-task-card", function (e) {
            draggedTask = this;
            $(this).addClass("abp-dragging");
            e.originalEvent.dataTransfer.effectAllowed = "move";
            e.originalEvent.dataTransfer.setData("text/plain", $(this).data("task"));
        });

        $board.on("dragend", ".abp-task-card", function () {
            $(this).removeClass("abp-dragging");
            $board.find(".abp-task-list").removeClass("abp-drag-over");
            draggedTask = null;
        });

        // Drag over column
        $board.on("dragover", ".abp-task-list", function (e) {
            e.preventDefault();
            e.originalEvent.dataTransfer.dropEffect = "move";
            $(this).addClass("abp-drag-over");
        });

        $board.on("dragleave", ".abp-task-list", function () {
            $(this).removeClass("abp-drag-over");
        });

        // Drop
        $board.on("drop", ".abp-task-list", (e) => {
            e.preventDefault();
            const $list = $(e.currentTarget);
            $list.removeClass("abp-drag-over");

            const task_name = e.originalEvent.dataTransfer.getData("text/plain");
            const new_column = $list.data("column");
            const new_order = $list.find(".abp-task-card").length;

            if (!task_name || !new_column) return;

            // Optimistically move card in DOM
            if (draggedTask) {
                $list.prepend(draggedTask);
                $(draggedTask).attr("data-column", new_column);
            }

            // Persist to server
            frappe.call({
                method: "project_abp.project_abp.doctype.abp_project.abp_project.move_task",
                args: { task_name, new_column, new_order },
                callback: (r) => {
                    if (!r.message || !r.message.success) {
                        frappe.show_alert({ message: "Failed to move task", indicator: "red" });
                        this.load_board(this.current_project);
                    }
                },
            });
        });

        // Click task card → open form
        $board.on("click", ".abp-task-card", function (e) {
            if ($(e.target).is("button, input")) return;
            const task = $(this).data("task");
            frappe.set_route("Form", "ABP Task", task);
        });

        // Quick add buttons
        $board.on("click", ".abp-add-task-btn", function () {
            const col = $(this).data("column");
            $board.find(`.abp-quick-add`).hide();
            $board.find(`.abp-quick-add[data-column="${col}"]`).show().find("input").focus();
        });

        $board.on("click", ".abp-quick-cancel", function () {
            $(this).closest(".abp-quick-add").hide().find("input").val("");
        });

        $board.on("click", ".abp-quick-save", (e) => {
            const $qa = $(e.currentTarget).closest(".abp-quick-add");
            const col = $qa.data("column");
            const title = $qa.find("input").val().trim();
            if (!title) return;

            frappe.call({
                method: "project_abp.project_abp.doctype.abp_task.abp_task.create_quick_task",
                args: { project: this.current_project, title, column: col },
                callback: (r) => {
                    if (r.message) {
                        frappe.show_alert({ message: `Task "${title}" created`, indicator: "green" });
                        $qa.hide().find("input").val("");
                        this.load_board(this.current_project);
                    }
                },
            });
        });

        $board.on("keydown", ".abp-quick-input", (e) => {
            if (e.key === "Enter") $(e.currentTarget).siblings(".abp-quick-actions").find(".abp-quick-save").click();
            if (e.key === "Escape") $(e.currentTarget).siblings(".abp-quick-actions").find(".abp-quick-cancel").click();
        });
    }

    show_new_task_dialog() {
        if (!this.current_project) {
            frappe.show_alert({ message: "Please select a project first", indicator: "orange" });
            return;
        }
        const d = new frappe.ui.Dialog({
            title: "New Task",
            fields: [
                { label: "Title", fieldname: "title", fieldtype: "Data", reqd: 1 },
                { label: "Type", fieldname: "task_type", fieldtype: "Select", options: "Task\nBug\nStory\nEpic\nImprovement", default: "Task" },
                { label: "Priority", fieldname: "priority", fieldtype: "Select", options: "Low\nMedium\nHigh\nUrgent\nCritical", default: "Medium" },
                { label: "Assigned To", fieldname: "assigned_to", fieldtype: "Link", options: "User" },
                { label: "Due Date", fieldname: "due_date", fieldtype: "Date" },
            ],
            primary_action_label: "Create",
            primary_action: (values) => {
                frappe.call({
                    method: "frappe.client.insert",
                    args: {
                        doc: {
                            doctype: "ABP Task",
                            project: this.current_project,
                            ...values,
                        },
                    },
                    callback: (r) => {
                        if (r.message) {
                            frappe.show_alert({ message: "Task created!", indicator: "green" });
                            d.hide();
                            this.load_board(this.current_project);
                        }
                    },
                });
            },
        });
        d.show();
    }

    render_empty_state() {
        this.$container.html(`
            <div class="abp-empty-state text-center" style="padding: 80px 20px;">
                <img src="/assets/frappe/images/ui-states/list-empty-state.svg" style="width:120px;opacity:.5"/>
                <h4 class="mt-4">No Projects Found</h4>
                <p class="text-muted">Create your first project to get started.</p>
                <a href="/app/abp-project/new-abp-project-1" class="btn btn-primary mt-2">
                    <i class="fa fa-plus mr-1"></i> New Project
                </a>
            </div>
        `);
    }
}

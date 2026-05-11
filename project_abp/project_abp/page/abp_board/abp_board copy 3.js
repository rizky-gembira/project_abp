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
        // FIX #1: use a dedicated container — never re-attach events to $container directly
        this.$container = $(wrapper).find(".page-content");
        this.current_project = null;
        this.board_data = null;
        // FIX #1: track whether drag/drop + click listeners are already bound
        this._events_bound = false;
        // FIX #4: track in-flight save to debounce quick-add
        this._saving = false;

        this.setup_toolbar();
        this.setup_realtime();
        this.load_projects();
    }

    // ── Toolbar ───────────────────────────────────────────────────────────────
    setup_toolbar() {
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

        // FIX #4: New Task — use frappe.ui.Dialog, NOT frappe.new_doc()
        this.page.add_button(__("New Task"), () => this.show_new_task_dialog(), {
            icon: "octicon octicon-plus",
        });

        // FIX #4: New Sprint — use frappe.ui.Dialog, NOT frappe.new_doc()
        this.page.add_button(__("New Sprint"), () => this.show_new_sprint_dialog());

        this.page.add_button(__("Refresh"), () => {
            if (this.current_project) this.load_board(this.current_project);
        });
    }

    // ── Realtime ──────────────────────────────────────────────────────────────
    setup_realtime() {
        frappe.realtime.on("abp_task_updated", (data) => {
            if (data.project === this.current_project) {
                this.load_board(this.current_project);
            }
        });
    }

    // ── Load projects ─────────────────────────────────────────────────────────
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

    // ── Load board data ───────────────────────────────────────────────────────
    load_board(project) {
        this.current_project = project;
        this.$container.html(
            `<div class="abp-loading text-center" style="padding:60px">
                <div class="spinner-border text-primary" role="status"></div>
                <p class="mt-3 text-muted">Loading board...</p>
            </div>`
        );
        // FIX #1: reset event binding flag so we re-bind after fresh render
        this._events_bound = false;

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

    // ── Render board ──────────────────────────────────────────────────────────
    render_board(data) {
        this.page.set_title(`${data.project} — Board`);

        const $board = $(`
            <div class="abp-board-wrapper">
                <div class="abp-board-header">
                    <span class="abp-project-title">${frappe.utils.escape_html(data.project)}</span>
                    <span class="abp-badge abp-badge-${(data.status || "open").toLowerCase().replace(/ /g, "-")}">${data.status}</span>
                </div>
                <div class="abp-kanban-board" id="abp-kanban-board"></div>
            </div>
        `);

        // FIX #1: fully replace DOM so old listeners are gone with old elements
        this.$container.empty().append($board);
        const $kanban = this.$container.find("#abp-kanban-board");

        (data.columns || [])
            .sort((a, b) => a.order - b.order)
            .forEach((col) => $kanban.append(this.render_column(col)));

        // FIX #1: bind events exactly once after fresh render
        if (!this._events_bound) {
            this.init_drag_drop();
            this._events_bound = true;
        }
    }

    // ── Render column ─────────────────────────────────────────────────────────
    render_column(col) {
        const taskCards = (col.tasks || [])
            .map((t) => this.render_task_card(t))
            .join("");

        return `
        <div class="abp-column" data-column="${frappe.utils.escape_html(col.column_name)}">
            <div class="abp-column-header" style="border-top: 3px solid ${col.color || "#007bff"}">
                <span class="abp-column-title">${frappe.utils.escape_html(col.column_name)}</span>
                <span class="abp-column-count badge">${(col.tasks || []).length}</span>
                <button class="abp-add-task-btn btn btn-xs"
                        data-column="${frappe.utils.escape_html(col.column_name)}"
                        title="Add task">
                    <i class="fa fa-plus"></i>
                </button>
            </div>
            <div class="abp-task-list" data-column="${frappe.utils.escape_html(col.column_name)}">
                ${taskCards}
                <div class="abp-quick-add"
                     data-column="${frappe.utils.escape_html(col.column_name)}"
                     style="display:none;">
                    <input class="form-control abp-quick-input" placeholder="Task title..." />
                    <div class="abp-quick-actions">
                        <button class="btn btn-primary btn-xs abp-quick-save">Add</button>
                        <button class="btn btn-default btn-xs abp-quick-cancel">Cancel</button>
                    </div>
                </div>
            </div>
        </div>`;
    }

    // ── Render task card ──────────────────────────────────────────────────────
    render_task_card(task) {
        const priority_colors = {
            Critical: "#dc3545", Urgent: "#fd7e14", High: "#ffc107",
            Medium: "#17a2b8", Low: "#6c757d", Lowest: "#adb5bd",
        };
        const type_icons = {
            Bug: "🐛", Story: "📖", Epic: "⚡", Improvement: "✨", Task: "✅",
        };

        const priority_color = priority_colors[task.priority] || "#6c757d";
        const type_icon = type_icons[task.task_type] || "✅";
        const due_label = task.due_date
            ? `<span class="abp-due-date ${this.is_overdue(task.due_date) ? "abp-overdue" : ""}">
                📅 ${frappe.datetime.str_to_user(task.due_date)}
               </span>`
            : "";
        const assignee = task.assigned_to
            ? `<span class="abp-avatar" title="${frappe.utils.escape_html(task.assigned_to)}">
                ${task.assigned_to.charAt(0).toUpperCase()}
               </span>`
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
                    <div class="abp-task-right">${points}${assignee}</div>
                </div>
            </div>
        </div>`;
    }

    is_overdue(date_str) {
        return frappe.datetime.str_to_obj(date_str) < new Date();
    }

    // ── Drag & Drop + Click events ────────────────────────────────────────────
    // FIX #1: All events are delegated from $container (single attachment point).
    //         Because render_board() calls $container.empty() first, old DOM
    //         is gone so we never accumulate duplicate handlers.
    init_drag_drop() {
        const $board = this.$container;
        let draggedTask = null;

        // ── drag start ──
        $board.on("dragstart.abpboard", ".abp-task-card", function (e) {
            draggedTask = this;
            $(this).addClass("abp-dragging");
            e.originalEvent.dataTransfer.effectAllowed = "move";
            e.originalEvent.dataTransfer.setData("text/plain", $(this).data("task"));
        });

        $board.on("dragend.abpboard", ".abp-task-card", function () {
            $(this).removeClass("abp-dragging");
            $board.find(".abp-task-list").removeClass("abp-drag-over");
            draggedTask = null;
        });

        // ── drag over column ──
        $board.on("dragover.abpboard", ".abp-task-list", function (e) {
            e.preventDefault();
            e.originalEvent.dataTransfer.dropEffect = "move";
            $(this).addClass("abp-drag-over");
        });

        $board.on("dragleave.abpboard", ".abp-task-list", function () {
            $(this).removeClass("abp-drag-over");
        });

        // ── drop ──
        $board.on("drop.abpboard", ".abp-task-list", (e) => {
            e.preventDefault();
            const $list = $(e.currentTarget);
            $list.removeClass("abp-drag-over");

            const task_name = e.originalEvent.dataTransfer.getData("text/plain");
            const new_column = $list.data("column");
            const new_order = $list.find(".abp-task-card").length;

            if (!task_name || !new_column) return;

            if (draggedTask) {
                $list.prepend(draggedTask);
                $(draggedTask).attr("data-column", new_column);
            }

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

        // ── click card → open form ──
        // FIX #1: use .abp-task-body as click target to avoid btn/input conflicts
        $board.on("click.abpboard", ".abp-task-card", function (e) {
            if ($(e.target).closest("button, input, .abp-quick-add").length) return;
            const task = $(this).data("task");
            if (task) frappe.set_route("Form", "ABP Task", task);
        });

        // ── quick add: show input ──
        $board.on("click.abpboard", ".abp-add-task-btn", function (e) {
            e.stopPropagation();
            const col = $(this).data("column");
            $board.find(".abp-quick-add").hide().find("input").val("");
            $board
                .find(`.abp-quick-add[data-column="${col}"]`)
                .show()
                .find("input")
                .focus();
        });

        // ── quick add: cancel ──
        $board.on("click.abpboard", ".abp-quick-cancel", function () {
            $(this).closest(".abp-quick-add").hide().find("input").val("");
        });

        // ── quick add: save ──
        // FIX #1: use _saving flag to prevent double-save on double-click
        $board.on("click.abpboard", ".abp-quick-save", (e) => {
            if (this._saving) return;
            const $qa = $(e.currentTarget).closest(".abp-quick-add");
            const col = $qa.data("column");
            const title = $qa.find("input").val().trim();
            if (!title) {
                frappe.show_alert({ message: "Please enter a task title", indicator: "orange" });
                return;
            }

            this._saving = true;
            $(e.currentTarget).prop("disabled", true);

            frappe.call({
                method: "project_abp.project_abp.doctype.abp_task.abp_task.create_quick_task",
                args: { project: this.current_project, title, column: col },
                callback: (r) => {
                    this._saving = false;
                    if (r.message) {
                        frappe.show_alert({
                            message: `Task "${title}" created`,
                            indicator: "green",
                        });
                        $qa.hide().find("input").val("");
                        this.load_board(this.current_project);
                    }
                },
                error: () => {
                    this._saving = false;
                    $(e.currentTarget).prop("disabled", false);
                }
            });
        });

        // ── quick add: Enter / Escape ──
        $board.on("keydown.abpboard", ".abp-quick-input", (e) => {
            if (e.key === "Enter") {
                $(e.currentTarget)
                    .closest(".abp-quick-add")
                    .find(".abp-quick-save")
                    .trigger("click");
            }
            if (e.key === "Escape") {
                $(e.currentTarget)
                    .closest(".abp-quick-add")
                    .hide()
                    .find("input")
                    .val("");
            }
        });
    }

    // ── New Task dialog ───────────────────────────────────────────────────────
    // FIX #4: Use frappe.ui.Dialog + frappe.client.insert
    show_new_task_dialog() {
        if (!this.current_project) {
            frappe.show_alert({
                message: "Please select a project first",
                indicator: "orange",
            });
            return;
        }

        // Get columns for this project to populate the column dropdown
        const col_options = (this.board_data?.columns || [])
            .sort((a, b) => a.order - b.order)
            .map((c) => c.column_name);

        const d = new frappe.ui.Dialog({
            title: __("New Task"),
            fields: [
                {
                    label: "Title",
                    fieldname: "title",
                    fieldtype: "Data",
                    reqd: 1,
                },
                {
                    label: "Column",
                    fieldname: "column",
                    fieldtype: "Select",
                    options: col_options.join("\n"),
                    default: col_options[0] || "",
                    reqd: 1,
                },
                { fieldtype: "Column Break" },
                {
                    label: "Type",
                    fieldname: "task_type",
                    fieldtype: "Select",
                    options: "Task\nBug\nStory\nEpic\nImprovement",
                    default: "Task",
                },
                {
                    label: "Priority",
                    fieldname: "priority",
                    fieldtype: "Select",
                    options: "Lowest\nLow\nMedium\nHigh\nUrgent\nCritical",
                    default: "Medium",
                },
                { fieldtype: "Section Break" },
                {
                    label: "Assigned To",
                    fieldname: "assigned_to",
                    fieldtype: "Link",
                    options: "User",
                },
                {
                    label: "Due Date",
                    fieldname: "due_date",
                    fieldtype: "Date",
                },
                {
                    label: "Story Points",
                    fieldname: "story_points",
                    fieldtype: "Int",
                },
            ],
            primary_action_label: __("Create Task"),
            primary_action: (values) => {
                if (!values.title) {
                    frappe.show_alert({ message: "Title is required", indicator: "red" });
                    return;
                }
                d.disable_primary_action();

                frappe.call({
                    method: "frappe.client.insert",
                    args: {
                        doc: {
                            doctype: "ABP Task",
                            project: this.current_project,
                            title: values.title,
                            column: values.column,
                            task_type: values.task_type,
                            priority: values.priority,
                            assigned_to: values.assigned_to || null,
                            due_date: values.due_date || null,
                            story_points: values.story_points || null,
                        },
                    },
                    callback: (r) => {
                        if (r.message) {
                            frappe.show_alert({
                                message: __(`Task "${values.title}" created!`),
                                indicator: "green",
                            });
                            d.hide();
                            this.load_board(this.current_project);
                        } else {
                            d.enable_primary_action();
                        }
                    },
                    error: () => d.enable_primary_action(),
                });
            },
        });
        d.show();
    }

    // ── New Sprint dialog ─────────────────────────────────────────────────────
    // FIX #4: Use frappe.ui.Dialog + frappe.client.insert
    show_new_sprint_dialog() {
        if (!this.current_project) {
            frappe.show_alert({
                message: "Please select a project first",
                indicator: "orange",
            });
            return;
        }

        const d = new frappe.ui.Dialog({
            title: __("New Sprint"),
            fields: [
                {
                    label: "Sprint Name",
                    fieldname: "sprint_name",
                    fieldtype: "Data",
                    reqd: 1,
                    description: "e.g. Sprint 1 - Mei 2025",
                },
                {
                    label: "Start Date",
                    fieldname: "start_date",
                    fieldtype: "Date",
                    reqd: 1,
                    default: frappe.datetime.get_today(),
                },
                {
                    label: "End Date",
                    fieldname: "end_date",
                    fieldtype: "Date",
                    reqd: 1,
                },
                {
                    label: "Sprint Goal",
                    fieldname: "goal",
                    fieldtype: "Small Text",
                    description: "Deskripsi singkat tujuan sprint",
                },
                {
                    label: "Status",
                    fieldname: "status",
                    fieldtype: "Select",
                    options: "Planned\nActive",
                    default: "Planned",
                },
            ],
            primary_action_label: __("Create Sprint"),
            primary_action: (values) => {
                d.disable_primary_action();

                frappe.call({
                    method: "frappe.client.insert",
                    args: {
                        doc: {
                            doctype: "ABP Sprint",
                            sprint_name: values.sprint_name,
                            project: this.current_project,
                            start_date: values.start_date,
                            end_date: values.end_date,
                            goal: values.goal || "",
                            status: values.status || "Planned",
                        },
                    },
                    callback: (r) => {
                        if (r.message) {
                            frappe.show_alert({
                                message: __(`Sprint "${values.sprint_name}" created!`),
                                indicator: "green",
                            });
                            d.hide();
                        } else {
                            d.enable_primary_action();
                        }
                    },
                    error: () => d.enable_primary_action(),
                });
            },
        });
        d.show();
    }

    // ── Empty state ───────────────────────────────────────────────────────────
    render_empty_state() {
        this.$container.html(`
            <div class="abp-empty-state text-center" style="padding: 80px 20px;">
                <img src="/assets/frappe/images/ui-states/list-empty-state.svg"
                     style="width:120px;opacity:.5"/>
                <h4 class="mt-4">No Projects Found</h4>
                <p class="text-muted">Create your first project to get started.</p>
                <button class="btn btn-primary mt-2" id="abp-create-project-btn">
                    <i class="fa fa-plus mr-1"></i> New Project
                </button>
            </div>
        `);
        // FIX #4: use set_route instead of frappe.new_doc
        this.$container.find("#abp-create-project-btn").on("click", () => {
            frappe.set_route("Form", "ABP Project", "new-abp-project-1");
        });
    }
}

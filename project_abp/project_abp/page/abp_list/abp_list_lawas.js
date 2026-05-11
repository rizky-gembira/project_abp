// ── ABP List View — Jira-style task list ─────────────────────────────────────
// Groups tasks by project, collapsible rows, inline status/priority edit,
// full-text search, multi-filter toolbar.

frappe.pages["abp-list"].on_page_load = function (wrapper) {
    var page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Project List",
        single_column: true,
    });
    frappe.abp_list = new ABPListView(page, wrapper);
};

class ABPListView {
    constructor(page, wrapper) {
        this.page      = page;
        this.wrapper   = wrapper;
        this.$content  = $(wrapper).find(".page-content");
        this.data      = null;
        this.filters   = { project: "", sprint: "", assignee: "", status: "", priority: "", search: "" };
        this._collapsed = new Set(); // project names that are collapsed

        this.setup_toolbar();
        this.render_skeleton();
        this.load_filter_options().then(() => this.load_data());
    }

    // ── Toolbar ───────────────────────────────────────────────────────────────
    setup_toolbar() {
        // Search
        this.search_field = this.page.add_field({
            label: "Search", fieldtype: "Data", fieldname: "search",
            placeholder: "Search tasks...",
            change: frappe.utils.debounce(() => {
                this.filters.search = this.search_field.get_value();
                this.load_data();
            }, 400),
        });

        // Project filter
        this.proj_field = this.page.add_field({
            label: "Project", fieldtype: "Link", fieldname: "project",
            options: "ABP Project",
            change: () => { this.filters.project = this.proj_field.get_value(); this.load_data(); },
        });

        // Status filter
        this.status_field = this.page.add_field({
            label: "Status", fieldtype: "Select", fieldname: "status",
            options: "\nOpen\nIn Progress\nIn Review\nDone\nCancelled",
            change: () => { this.filters.status = this.status_field.get_value(); this.load_data(); },
        });

        // Priority filter
        this.priority_field = this.page.add_field({
            label: "Priority", fieldtype: "Select", fieldname: "priority",
            options: "\nLowest\nLow\nMedium\nHigh\nUrgent\nCritical",
            change: () => { this.filters.priority = this.priority_field.get_value(); this.load_data(); },
        });

        // Assignee filter
        this.assignee_field = this.page.add_field({
            label: "Assignee", fieldtype: "Link", fieldname: "assignee",
            options: "User",
            change: () => { this.filters.assignee = this.assignee_field.get_value(); this.load_data(); },
        });

        this.page.add_button(__("Clear Filters"), () => this.clear_filters());
        this.page.add_button(__("⟳ Refresh"),     () => this.load_data());

        // New Task
        this.page.add_button(__("New Task"), () => this.show_new_task_dialog(), {
            icon: "octicon octicon-plus",
        });
    }

    clear_filters() {
        this.filters = { project: "", sprint: "", assignee: "", status: "", priority: "", search: "" };
        this.search_field.set_value("");
        this.proj_field.set_value("");
        this.status_field.set_value("");
        this.priority_field.set_value("");
        this.assignee_field.set_value("");
        this.load_data();
    }

    // ── Skeleton ──────────────────────────────────────────────────────────────
    render_skeleton() {
        this.$content.html(`
            <div id="abp-list-wrapper" class="abp-list-wrapper">
                <div id="abp-list-summary" class="abp-list-summary"></div>
                <div id="abp-list-table-wrap" class="abp-list-table-wrap">
                    <div class="text-center text-muted" style="padding:80px">
                        <div class="spinner-border text-primary"></div>
                        <p class="mt-3">Loading...</p>
                    </div>
                </div>
            </div>
        `);
    }

    // ── Load filter options (dropdown data) ───────────────────────────────────
    load_filter_options() {
        return frappe.call({
            method: "project_abp.project_abp.page.abp_list.abp_list.get_filter_options",
        }).then(r => {
            this._filter_opts = r.message || {};
        });
    }

    // ── Load data ─────────────────────────────────────────────────────────────
    load_data() {
        const f = this.filters;
        frappe.call({
            method: "project_abp.project_abp.page.abp_list.abp_list.get_list_data",
            args: {
                project:  f.project  || null,
                sprint:   f.sprint   || null,
                assignee: f.assignee || null,
                status:   f.status   || null,
                priority: f.priority || null,
                search:   f.search   || null,
            },
            callback: r => {
                if (r.message) {
                    this.data = r.message;
                    this.render(r.message);
                }
            },
        });
    }

    // ── Render ────────────────────────────────────────────────────────────────
    render(data) {
        const { projects, total_tasks } = data;
        this.page.set_title(`Project List — ${total_tasks} tasks`);

        // Summary bar
        const allDone = projects.reduce((s, p) => s + p.done_tasks, 0);
        const pct     = total_tasks ? Math.round(allDone / total_tasks * 100) : 0;
        $("#abp-list-summary").html(`
            <div class="abp-lv-summary">
                <span class="abp-lv-stat">${projects.length} projects</span>
                <span class="abp-lv-dot">·</span>
                <span class="abp-lv-stat">${total_tasks} tasks</span>
                <span class="abp-lv-dot">·</span>
                <span class="abp-lv-stat">${allDone} done</span>
                <span class="abp-lv-dot">·</span>
                <div class="abp-lv-mini-bar">
                    <div class="abp-lv-mini-fill" style="width:${pct}%"></div>
                </div>
                <span class="abp-lv-pct">${pct}%</span>
            </div>
        `);

        if (!projects.length) {
            $("#abp-list-table-wrap").html(`
                <div class="text-center text-muted" style="padding:60px">
                    <p>No tasks found. Try adjusting filters.</p>
                </div>`);
            return;
        }

        // Build table
        const $wrap = $("#abp-list-table-wrap");
        $wrap.empty();

        const $table = $(`
            <table class="abp-lv-table">
                <thead>
                    <tr class="abp-lv-head">
                        <th class="abp-lv-th abp-lv-col-title">
                            <span class="abp-lv-th-inner">Task</span>
                        </th>
                        <th class="abp-lv-th abp-lv-col-type">Type</th>
                        <th class="abp-lv-th abp-lv-col-status">Status</th>
                        <th class="abp-lv-th abp-lv-col-priority">Priority</th>
                        <th class="abp-lv-th abp-lv-col-assignee">Assignee</th>
                        <th class="abp-lv-th abp-lv-col-sprint">Sprint</th>
                        <th class="abp-lv-th abp-lv-col-due">Due</th>
                        <th class="abp-lv-th abp-lv-col-progress">Progress</th>
                        <th class="abp-lv-th abp-lv-col-pts">Pts</th>
                    </tr>
                </thead>
                <tbody id="abp-lv-body"></tbody>
            </table>
        `);
        $wrap.append($table);

        const $body = $table.find("#abp-lv-body");

        projects.forEach(proj => {
            // Project group row
            const isCollapsed = this._collapsed.has(proj.project);
            const statusBadge = this._status_badge(proj.status);
            const progBar     = this._mini_progress(proj.progress);

            $body.append(`
                <tr class="abp-lv-project-row" data-project="${proj.project}">
                    <td colspan="9">
                        <div class="abp-lv-project-cell">
                            <button class="abp-lv-collapse-btn ${isCollapsed ? "abp-lv-collapsed" : ""}"
                                    data-project="${proj.project}">
                                <i class="fa fa-chevron-${isCollapsed ? "right" : "down"}"></i>
                            </button>
                            <span class="abp-lv-project-icon">📁</span>
                            <a class="abp-lv-project-name" href="#"
                               onclick="frappe.set_route('Form','ABP Project','${proj.project}');return false;">
                                ${frappe.utils.escape_html(proj.project_name)}
                            </a>
                            ${statusBadge}
                            <span class="abp-lv-task-count">${proj.done_tasks}/${proj.total_tasks} tasks</span>
                            ${progBar}
                            <button class="abp-lv-add-task btn btn-xs btn-default ml-auto"
                                    data-project="${proj.project}">
                                + Task
                            </button>
                        </div>
                    </td>
                </tr>
            `);

            // Task rows
            if (!isCollapsed) {
                proj.tasks.forEach((task, idx) => {
                    $body.append(this._render_task_row(task, idx));
                });

                // "Load more" placeholder if needed
                if (proj.tasks.length === 0) {
                    $body.append(`
                        <tr class="abp-lv-empty-row" data-project="${proj.project}">
                            <td colspan="9" class="abp-lv-empty-cell">
                                No tasks in this project
                            </td>
                        </tr>
                    `);
                }
            }
        });

        this._bind_events($table);
    }

    // ── Render single task row ────────────────────────────────────────────────
    _render_task_row(task, idx) {
        const TYPE_ICON = { Bug: "🐛", Story: "📖", Epic: "⚡", Improvement: "✨", Task: "✅" };
        const PRIORITY_COLOR = {
            Critical: "#dc3545", Urgent: "#fd7e14", High: "#ffc107",
            Medium: "#17a2b8", Low: "#6c757d", Lowest: "#adb5bd",
        };
        const STATUS_COLOR = {
            "Open": "#6c757d", "In Progress": "#fd7e14",
            "In Review": "#6f42c1", "Done": "#28a745", "Cancelled": "#dc3545",
        };

        const icon      = TYPE_ICON[task.task_type] || "✅";
        const pColor    = PRIORITY_COLOR[task.priority] || "#6c757d";
        const sColor    = STATUS_COLOR[task.status]   || "#6c757d";
        const isOverdue = task.due_date && new Date(task.due_date) < new Date() && task.status !== "Done";
        const dueLabel  = task.due_date
            ? `<span class="${isOverdue ? "abp-lv-overdue" : "abp-lv-due"}">${frappe.datetime.str_to_user(task.due_date)}</span>`
            : `<span class="abp-lv-no-val">—</span>`;
        const assigneeLabel = task.assigned_to
            ? `<span class="abp-lv-avatar" title="${frappe.utils.escape_html(task.assigned_to)}">${task.assigned_to.charAt(0).toUpperCase()}</span><span class="abp-lv-assignee-name">${frappe.utils.escape_html(task.assigned_to.split("@")[0])}</span>`
            : `<span class="abp-lv-no-val">Unassigned</span>`;
        const sprintLabel = task.sprint
            ? `<span class="abp-lv-sprint-chip">${frappe.utils.escape_html(task.sprint)}</span>`
            : `<span class="abp-lv-no-val">—</span>`;
        const ptsLabel = task.story_points
            ? `<span class="abp-lv-pts">${task.story_points}</span>`
            : `<span class="abp-lv-no-val">—</span>`;

        // Progress from actual vs estimated hours
        let taskProg = 0;
        if (task.estimated_hours > 0 && task.actual_hours > 0) {
            taskProg = Math.min(100, Math.round(task.actual_hours / task.estimated_hours * 100));
        } else if (task.status === "Done") {
            taskProg = 100;
        } else if (task.status === "In Progress") {
            taskProg = 40;
        } else if (task.status === "In Review") {
            taskProg = 70;
        }

        return `
        <tr class="abp-lv-task-row ${idx % 2 === 0 ? "" : "abp-lv-row-alt"}"
            data-task="${task.name}"
            data-project="${task.project}">

            <td class="abp-lv-td abp-lv-col-title">
                <div class="abp-lv-title-cell">
                    <span class="abp-lv-task-icon">${icon}</span>
                    <a class="abp-lv-task-link"
                       href="/app/abp-task/${task.name}"
                       title="${frappe.utils.escape_html(task.title)}">
                        ${frappe.utils.escape_html(task.title)}
                    </a>
                    <span class="abp-lv-task-id">${task.name}</span>
                </div>
            </td>

            <td class="abp-lv-td abp-lv-col-type">
                <span class="abp-lv-type-chip">${task.task_type || "Task"}</span>
            </td>

            <td class="abp-lv-td abp-lv-col-status">
                <span class="abp-lv-status-pill"
                      style="background:${sColor}20;color:${sColor};border-color:${sColor}40"
                      data-field="status" data-task="${task.name}">
                    ${task.status}
                </span>
            </td>

            <td class="abp-lv-td abp-lv-col-priority">
                <span class="abp-lv-priority-badge"
                      style="color:${pColor}"
                      data-field="priority" data-task="${task.name}">
                    <span class="abp-lv-priority-dot" style="background:${pColor}"></span>
                    ${task.priority || "—"}
                </span>
            </td>

            <td class="abp-lv-td abp-lv-col-assignee">
                <div class="abp-lv-assignee-cell">${assigneeLabel}</div>
            </td>

            <td class="abp-lv-td abp-lv-col-sprint">${sprintLabel}</td>

            <td class="abp-lv-td abp-lv-col-due">${dueLabel}</td>

            <td class="abp-lv-td abp-lv-col-progress">
                <div class="abp-lv-prog-wrap">
                    <div class="abp-lv-prog-bar">
                        <div class="abp-lv-prog-fill"
                             style="width:${taskProg}%;background:${taskProg===100?"#28a745":"#17a2b8"}">
                        </div>
                    </div>
                    <span class="abp-lv-prog-pct">${taskProg}%</span>
                </div>
            </td>

            <td class="abp-lv-td abp-lv-col-pts">${ptsLabel}</td>
        </tr>`;
    }

    // ── Bind table events ─────────────────────────────────────────────────────
    _bind_events($table) {
        const self = this;

        // Collapse / expand project group
        $table.on("click", ".abp-lv-collapse-btn", function () {
            const proj = $(this).data("project");
            if (self._collapsed.has(proj)) {
                self._collapsed.delete(proj);
            } else {
                self._collapsed.add(proj);
            }
            self.render(self.data);
        });

        // Click task row → open form
        $table.on("click", ".abp-lv-task-row", function (e) {
            if ($(e.target).is("a, button, span[data-field]")) return;
            const task = $(this).data("task");
            if (task) frappe.set_route("Form", "ABP Task", task);
        });

        // Inline status click → quick edit popover
        $table.on("click", "span[data-field='status']", function (e) {
            e.stopPropagation();
            self._show_inline_select($(this), "status",
                ["Open", "In Progress", "In Review", "Done", "Cancelled"]);
        });

        // Inline priority click
        $table.on("click", "span[data-field='priority']", function (e) {
            e.stopPropagation();
            self._show_inline_select($(this), "priority",
                ["Lowest", "Low", "Medium", "High", "Urgent", "Critical"]);
        });

        // Add task from project row
        $table.on("click", ".abp-lv-add-task", function () {
            self.show_new_task_dialog($(this).data("project"));
        });
    }

    // ── Inline select popover ─────────────────────────────────────────────────
    _show_inline_select($el, field, options) {
        $(".abp-lv-inline-pop").remove();
        const taskName = $el.data("task");
        const $pop = $(`
            <div class="abp-lv-inline-pop">
                ${options.map(o => `<div class="abp-lv-pop-opt" data-val="${o}">${o}</div>`).join("")}
            </div>
        `);

        $("body").append($pop);
        const offset = $el.offset();
        $pop.css({ top: offset.top + $el.outerHeight() + 4, left: offset.left, zIndex: 9999 });

        $pop.on("click", ".abp-lv-pop-opt", (e) => {
            const val = $(e.currentTarget).data("val");
            frappe.db.set_value("ABP Task", taskName, { [field]: val }).then(() => {
                frappe.show_alert({ message: `${field} updated to ${val}`, indicator: "green" });
                $pop.remove();
                this.load_data();
            });
        });

        $(document).one("click", () => $pop.remove());
    }

    // ── New Task dialog ───────────────────────────────────────────────────────
    show_new_task_dialog(project = null) {
        const d = new frappe.ui.Dialog({
            title: __("New Task"),
            fields: [
                { label: "Title",    fieldname: "title",    fieldtype: "Data",   reqd: 1 },
                { label: "Project",  fieldname: "project",  fieldtype: "Link",   options: "ABP Project", reqd: 1, default: project || "" },
                { fieldtype: "Column Break" },
                { label: "Type",     fieldname: "task_type",fieldtype: "Select", options: "Task\nBug\nStory\nEpic\nImprovement", default: "Task" },
                { label: "Priority", fieldname: "priority", fieldtype: "Select", options: "Lowest\nLow\nMedium\nHigh\nUrgent\nCritical", default: "Medium" },
                { fieldtype: "Section Break" },
                { label: "Assigned To", fieldname: "assigned_to", fieldtype: "Link", options: "User" },
                { label: "Due Date",    fieldname: "due_date",    fieldtype: "Date" },
                { label: "Story Points",fieldname: "story_points",fieldtype: "Int" },
            ],
            primary_action_label: __("Create"),
            primary_action: (vals) => {
                d.disable_primary_action();
                frappe.call({
                    method: "frappe.client.insert",
                    args: { doc: { doctype: "ABP Task", ...vals } },
                    callback: (r) => {
                        if (r.message) {
                            frappe.show_alert({ message: "Task created!", indicator: "green" });
                            d.hide();
                            this.load_data();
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

    // ── Helpers ───────────────────────────────────────────────────────────────
    _status_badge(status) {
        const colors = {
            Open: "#6c757d", "In Progress": "#fd7e14",
            "On Hold": "#c084fc", Completed: "#28a745", Cancelled: "#dc3545",
        };
        const c = colors[status] || "#6c757d";
        return `<span class="abp-lv-proj-status" style="background:${c}20;color:${c};border:1px solid ${c}40">${status}</span>`;
    }

    _mini_progress(pct) {
        const col = pct === 100 ? "#28a745" : pct > 50 ? "#17a2b8" : "#fd7e14";
        return `
            <div class="abp-lv-proj-prog">
                <div class="abp-lv-proj-prog-fill" style="width:${pct}%;background:${col}"></div>
            </div>
            <span class="abp-lv-proj-pct">${pct}%</span>
        `;
    }
}

import frappe
from frappe.model.document import Document


class ABPProject(Document):

    def validate(self):
        self.validate_dates()
        self.set_default_columns()

    def validate_dates(self):
        if self.expected_start_date and self.expected_end_date:
            if self.expected_end_date < self.expected_start_date:
                frappe.throw("Expected End Date cannot be before Expected Start Date")

    def set_default_columns(self):
        """Set default Kanban columns if none defined."""
        if not self.columns:
            default_columns = ["Backlog", "To Do", "In Progress", "In Review", "Done"]
            for i, col in enumerate(default_columns):
                self.append("columns", {
                    "column_name": col,
                    "color": self._default_color(i),
                    "order": i
                })

    def _default_color(self, index):
        colors = ["#6c757d", "#007bff", "#fd7e14", "#6f42c1", "#28a745"]
        return colors[index % len(colors)]

    def after_insert(self):
        frappe.publish_realtime(
            "abp_project_created",
            {"project": self.name},
            user=frappe.session.user
        )


# @frappe.whitelist()
# def get_project_board_data(project):
#     """Return all columns and tasks for the Kanban board."""
#     project_doc = frappe.get_doc("ABP Project", project)

#     columns = []
#     for col in project_doc.columns:
#         tasks = frappe.get_all(
#             "ABP Task",
#             filters={"project": project, "column": col.column_name, "is_deleted": 0},
#             fields=[
#                 "name", "title", "status", "priority", "assigned_to",
#                 "due_date", "story_points", "task_type", "column", "order_idx"
#             ],
#             order_by="order_idx asc"
#         )
#         columns.append({
#             "column_name": col.column_name,
#             "color": col.color,
#             "order": col.order,
#             "tasks": tasks
#         })

#     return {
#         "project": project_doc.project_name,
#         "status": project_doc.status,
#         "columns": columns
#     }
@frappe.whitelist()
def get_project_board_data(project=None, department=None):
    """Return all columns and tasks for the Kanban board with optional department filter."""

    # =========================
    # VALIDASI PROJECT
    # =========================
    if not project and not department:
        return {"columns": []}

    # =========================
    # FILTER PROJECT BY DEPARTMENT
    # =========================
    project_filters = {}

    if project:
        project_filters["name"] = project

    if department:
        project_filters["department"] = department

    projects = frappe.get_all(
        "ABP Project",
        filters=project_filters,
        fields=["name", "project_name", "status"]
    )

    if not projects:
        return {"columns": []}

    # 👉 Kalau project spesifik → 1
    project_doc = frappe.get_doc("ABP Project", projects[0].name)

    columns = []

    for col in project_doc.columns:
        tasks = frappe.get_all(
            "ABP Task",
            filters={
                "project": project_doc.name,
                "column": col.column_name,
                "is_deleted": 0
            },
            fields=[
                "name", "title", "status", "priority", "assigned_to",
                "due_date", "story_points", "task_type", "column", "order_idx"
            ],
            order_by="order_idx asc"
        )

        columns.append({
            "column_name": col.column_name,
            "color": col.color,
            "order": col.order,
            "tasks": tasks
        })

    return {
        "project": project_doc.project_name,
        "status": project_doc.status,
        "columns": columns
    }

@frappe.whitelist()
def move_task(task_name, new_column, new_order):
    """Move a task to a different column (drag & drop)."""
    task = frappe.get_doc("ABP Task", task_name)
    task.column = new_column
    task.order_idx = int(new_order)
    task.save(ignore_permissions=False)
    return {"success": True}


@frappe.whitelist()
def get_project_members(project):
    members = frappe.get_all(
        "ABP Project Member",
        filters={"parent": project},
        fields=["user", "role"]
    )
    return members

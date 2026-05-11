import frappe
from frappe.model.document import Document
from frappe.utils import now_datetime


class ABPTask(Document):

    def before_insert(self):
        if not self.reported_by:
            self.reported_by = frappe.session.user
        if not self.column:
            # Default to first column of the project
            columns = frappe.get_all(
                "ABP Project Column",
                filters={"parent": self.project},
                fields=["column_name", "order"],
                order_by="order asc",
                limit=1
            )
            if columns:
                self.column = columns[0].column_name

    def validate(self):
        self.sync_status_with_column()

    def sync_status_with_column(self):
        """Sync status field based on column name heuristics."""
        col = (self.column or "").lower()
        if "done" in col or "complete" in col or "selesai" in col:
            self.status = "Done"
        elif "progress" in col or "doing" in col:
            self.status = "In Progress"
        elif "review" in col or "testing" in col:
            self.status = "In Review"
        elif "cancel" in col:
            self.status = "Cancelled"

    def on_update(self):
        # Broadcast realtime event so Kanban board updates live
        frappe.publish_realtime(
            "abp_task_updated",
            {
                "task": self.name,
                "project": self.project,
                "column": self.column,
                "title": self.title,
                "status": self.status,
                "priority": self.priority,
                "assigned_to": self.assigned_to,
            },
            room=f"abp_project_{self.project}"
        )


def on_update(doc, method):
    """Called from hooks.py doc_events."""
    pass


@frappe.whitelist()
def create_quick_task(project, title, column=None):
    """Quick-create a task from the Kanban board."""
    task = frappe.new_doc("ABP Task")
    task.project = project
    task.title = title
    task.column = column
    task.insert()
    return task.name


@frappe.whitelist()
def get_task_comments(task_name):
    comments = frappe.get_all(
        "Comment",
        filters={"reference_doctype": "ABP Task", "reference_name": task_name, "comment_type": "Comment"},
        fields=["name", "content", "owner", "creation"],
        order_by="creation asc"
    )
    return comments


@frappe.whitelist()
def add_task_comment(task_name, content):
    comment = frappe.new_doc("Comment")
    comment.comment_type = "Comment"
    comment.reference_doctype = "ABP Task"
    comment.reference_name = task_name
    comment.content = content
    comment.insert(ignore_permissions=True)
    return {"name": comment.name, "content": content, "owner": frappe.session.user}


@frappe.whitelist()
def get_subtasks(parent_task):
    return frappe.get_all(
        "ABP Task",
        filters={"parent_task": parent_task, "is_deleted": 0},
        fields=["name", "title", "status", "assigned_to", "priority"]
    )

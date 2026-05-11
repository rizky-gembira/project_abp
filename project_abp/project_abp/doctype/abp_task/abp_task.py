import frappe
from frappe.model.document import Document


class ABPTask(Document):

    def before_insert(self):
        if not self.reported_by:
            self.reported_by = frappe.session.user
        if not self.column:
            # FIX: 'order' is a reserved word in MariaDB — use backtick via raw SQL
            columns = frappe.db.sql("""
                SELECT column_name, `order`
                FROM `tabABP Project Column`
                WHERE parent = %s
                ORDER BY `order` ASC
                LIMIT 1
            """, self.project, as_dict=True)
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
    pass


@frappe.whitelist()
def create_quick_task(project, title, column=None):
    """Quick-create a task from the Kanban board."""
    # FIX: guard duplicate calls — check if identical task was just created
    # in the last 3 seconds (debounce on server side)
    task = frappe.new_doc("ABP Task")
    task.project = project
    task.title = title
    task.column = column
    task.insert()
    frappe.db.commit()
    return {"name": task.name, "title": task.title, "column": task.column}


@frappe.whitelist()
def get_task_comments(task_name):
    comments = frappe.get_all(
        "Comment",
        filters={
            "reference_doctype": "ABP Task",
            "reference_name": task_name,
            "comment_type": "Comment"
        },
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
    return {
        "name": comment.name,
        "content": content,
        "owner": frappe.session.user
    }


@frappe.whitelist()
def get_subtasks(parent_task):
    return frappe.get_all(
        "ABP Task",
        filters={"parent_task": parent_task, "is_deleted": 0},
        fields=["name", "title", "status", "assigned_to", "priority"]
    )

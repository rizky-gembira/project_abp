import frappe
from frappe.model.document import Document


class ABPSprint(Document):

    def validate(self):
        if self.start_date and self.end_date:
            if self.end_date < self.start_date:
                frappe.throw("Sprint End Date cannot be before Start Date")
        self.validate_one_active_sprint()

    def validate_one_active_sprint(self):
        if self.status == "Active":
            existing = frappe.get_all(
                "ABP Sprint",
                filters={
                    "project": self.project,
                    "status": "Active",
                    "name": ["!=", self.name]
                }
            )
            if existing:
                frappe.throw(
                    f"Project {self.project} already has an active sprint. "
                    "Please complete or cancel it before starting a new one."
                )

    @frappe.whitelist()
    def get_sprint_stats(self):
        tasks = frappe.get_all(
            "ABP Task",
            filters={"sprint": self.name, "is_deleted": 0},
            fields=["status", "story_points"]
        )
        total = len(tasks)
        done = sum(1 for t in tasks if t.status == "Done")
        total_points = sum((t.story_points or 0) for t in tasks)
        done_points = sum((t.story_points or 0) for t in tasks if t.status == "Done")
        return {
            "total_tasks": total,
            "done_tasks": done,
            "total_points": total_points,
            "done_points": done_points,
            "progress_pct": round((done / total * 100) if total else 0, 1)
        }


@frappe.whitelist()
def get_sprint_tasks(sprint):
    return frappe.get_all(
        "ABP Task",
        filters={"sprint": sprint, "is_deleted": 0},
        fields=["name", "title", "status", "priority", "assigned_to", "story_points", "due_date"]
    )

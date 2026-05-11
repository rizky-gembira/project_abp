import frappe
from frappe.model.document import Document
from frappe.utils import time_diff_in_hours, now_datetime


class ABPTimeLog(Document):

    def before_insert(self):
        if not self.user:
            self.user = frappe.session.user

    def validate(self):
        self.validate_times()
        self.calculate_hours()
        self.calculate_billing()

    def validate_times(self):
        if self.from_time and self.to_time:
            if self.to_time <= self.from_time:
                frappe.throw("To Time must be after From Time")

    def calculate_hours(self):
        if self.from_time and self.to_time:
            self.hours = round(time_diff_in_hours(self.to_time, self.from_time), 2)

    def calculate_billing(self):
        if self.billable and self.billing_rate and self.hours:
            self.billing_amount = round(self.billing_rate * self.hours, 2)
        else:
            self.billing_amount = 0

    def on_submit(self):
        self._update_task_actual_hours()

    def on_cancel(self):
        self._update_task_actual_hours()

    def _update_task_actual_hours(self):
        """Recalculate actual_hours on the linked task."""
        if not self.task:
            return
        total = frappe.db.sql("""
            SELECT COALESCE(SUM(hours), 0)
            FROM `tabABP Time Log`
            WHERE task = %s AND docstatus = 1
        """, self.task)[0][0]
        frappe.db.set_value("ABP Task", self.task, "actual_hours", total)


# ── Whitelisted API methods ──────────────────────────────────────────────────

@frappe.whitelist()
def start_timer(task):
    """Start a new time log (from_time = now, no to_time yet)."""
    # Check if user already has an open timer for this task
    open_log = frappe.get_all(
        "ABP Time Log",
        filters={"task": task, "user": frappe.session.user, "to_time": ["is", "not set"], "docstatus": 0},
        limit=1
    )
    if open_log:
        frappe.throw("You already have a running timer for this task.")

    tl = frappe.new_doc("ABP Time Log")
    tl.task = task
    tl.user = frappe.session.user
    tl.from_time = now_datetime()
    tl.insert()
    return tl.name


@frappe.whitelist()
def stop_timer(time_log_name, note=None):
    """Set to_time = now and calculate hours."""
    tl = frappe.get_doc("ABP Time Log", time_log_name)
    if tl.user != frappe.session.user:
        frappe.throw("You can only stop your own timer.")
    tl.to_time = now_datetime()
    if note:
        tl.note = note
    tl.save()
    return {"name": tl.name, "hours": tl.hours}


@frappe.whitelist()
def get_task_time_logs(task):
    logs = frappe.get_all(
        "ABP Time Log",
        filters={"task": task},
        fields=["name", "user", "from_time", "to_time", "hours", "note", "billable", "billing_amount", "docstatus"],
        order_by="from_time desc"
    )
    total_hours = sum(l.hours or 0 for l in logs if l.docstatus == 1)
    return {"logs": logs, "total_hours": round(total_hours, 2)}


@frappe.whitelist()
def get_project_time_summary(project):
    """Return per-user and per-task time summary for a project."""
    rows = frappe.db.sql("""
        SELECT
            tl.user,
            tl.task,
            t.title AS task_title,
            SUM(tl.hours) AS total_hours,
            SUM(CASE WHEN tl.billable=1 THEN tl.billing_amount ELSE 0 END) AS billable_amount
        FROM `tabABP Time Log` tl
        JOIN `tabABP Task` t ON t.name = tl.task
        WHERE t.project = %s AND tl.docstatus = 1
        GROUP BY tl.user, tl.task
        ORDER BY total_hours DESC
    """, project, as_dict=True)
    return rows

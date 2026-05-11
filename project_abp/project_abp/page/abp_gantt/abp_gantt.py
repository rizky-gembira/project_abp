import frappe


def get_context(context):
    context.projects = frappe.get_all(
        "ABP Project",
        filters={"status": ["not in", ["Cancelled"]]},
        fields=["name", "project_name", "status", "expected_start_date", "expected_end_date"]
    )


@frappe.whitelist()
def get_gantt_data(project, group_by="task"):
    """
    Return tasks formatted for Frappe Gantt (dhtmlx-gantt compatible).
    group_by: 'task' | 'sprint' | 'assignee'
    """
    tasks = frappe.get_all(
        "ABP Task",
        filters={"project": project, "is_deleted": 0},
        fields=[
            "name", "title", "status", "priority", "assigned_to",
            "due_date", "sprint", "story_points", "parent_task",
            "task_type", "column"
        ]
    )

    # Fetch project expected dates as fallback
    proj = frappe.get_value(
        "ABP Project", project,
        ["expected_start_date", "expected_end_date"],
        as_dict=True
    )

    gantt_tasks = []
    for t in tasks:
        start = t.get("expected_start_date") or proj.get("expected_start_date") or frappe.utils.today()
        end = t.get("due_date") or proj.get("expected_end_date") or frappe.utils.add_days(frappe.utils.today(), 7)

        # Ensure end >= start
        if end < start:
            end = frappe.utils.add_days(start, 1)

        progress = _status_to_progress(t.status)

        gantt_tasks.append({
            "id": t.name,
            "name": t.title,
            "start": str(start),
            "end": str(end),
            "progress": progress,
            "dependencies": t.parent_task or "",
            "custom_class": f"abp-gantt-{t.priority.lower() if t.priority else 'medium'}",
            "assigned_to": t.assigned_to or "",
            "sprint": t.sprint or "",
            "status": t.status,
            "task_type": t.task_type or "Task",
        })

    return gantt_tasks


def _status_to_progress(status):
    mapping = {
        "Open": 0,
        "In Progress": 40,
        "In Review": 70,
        "Done": 100,
        "Cancelled": 0,
    }
    return mapping.get(status, 0)

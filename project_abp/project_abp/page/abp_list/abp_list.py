import frappe


def get_context(context):
    pass


@frappe.whitelist()
def get_list_data(project=None, sprint=None, assignee=None,
                  status=None, priority=None, search=None):
    """
    Return projects with nested tasks for the list view.
    Supports filtering by project, sprint, assignee, status, priority, search.
    """
    task_filters = {"is_deleted": 0}
    if project:
        task_filters["project"] = project
    if sprint:
        task_filters["sprint"] = sprint
    if assignee:
        task_filters["assigned_to"] = assignee
    if status:
        task_filters["status"] = status
    if priority:
        task_filters["priority"] = priority

    tasks = frappe.get_all(
        "ABP Task",
        filters=task_filters,
        fields=[
            "name", "title", "project", "column", "status", "priority",
            "task_type", "assigned_to", "due_date", "story_points",
            "estimated_hours", "actual_hours", "sprint", "parent_task",
            "creation", "modified"
        ],
        order_by="project asc, modified desc",
        limit=500
    )

    # Apply search filter (title or name)
    if search:
        q = search.lower()
        tasks = [t for t in tasks if q in (t.title or "").lower() or q in (t.name or "").lower()]

    # Group tasks by project
    project_map = {}
    for t in tasks:
        proj = t.project
        if proj not in project_map:
            project_map[proj] = []
        project_map[proj].append(t)

    # Fetch project meta for each project that has tasks
    projects_with_tasks = list(project_map.keys())
    if not projects_with_tasks:
        return {"projects": [], "total_tasks": 0}

    project_docs = frappe.get_all(
        "ABP Project",
        filters={"name": ["in", projects_with_tasks]},
        fields=["name", "project_name", "status", "priority",
                "expected_start_date", "expected_end_date", "project_manager"]
    )

    # Build response
    result = []
    for proj_doc in project_docs:
        proj_tasks = project_map.get(proj_doc.name, [])
        total      = len(proj_tasks)
        done       = sum(1 for t in proj_tasks if t.status == "Done")
        progress   = round(done / total * 100) if total else 0

        result.append({
            "project":       proj_doc.name,
            "project_name":  proj_doc.project_name,
            "status":        proj_doc.status,
            "priority":      proj_doc.priority,
            "manager":       proj_doc.project_manager,
            "start_date":    str(proj_doc.expected_start_date or ""),
            "end_date":      str(proj_doc.expected_end_date or ""),
            "total_tasks":   total,
            "done_tasks":    done,
            "progress":      progress,
            "tasks":         proj_tasks,
        })

    return {
        "projects": result,
        "total_tasks": len(tasks),
    }


@frappe.whitelist()
def get_filter_options():
    """Return distinct values for filter dropdowns."""
    users = frappe.get_all("User",
        filters={"enabled": 1, "user_type": "System User"},
        fields=["name", "full_name"], limit=200)

    sprints = frappe.get_all("ABP Sprint",
        filters={"status": ["in", ["Planned", "Active"]]},
        fields=["name", "sprint_name", "project"], limit=100)

    projects = frappe.get_all("ABP Project",
        filters={"status": ["not in", ["Cancelled"]]},
        fields=["name", "project_name"], limit=100)

    return {
        "users":    users,
        "sprints":  sprints,
        "projects": projects,
    }

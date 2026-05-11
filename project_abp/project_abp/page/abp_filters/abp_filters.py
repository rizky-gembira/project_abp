import frappe
from frappe.utils import today, add_days, getdate

# ─────────────────────────────────────────────────────────────────────────────
#  Shared helper — dipakai oleh gantt, board, list
# ─────────────────────────────────────────────────────────────────────────────

@frappe.whitelist()
def get_filter_meta():
    """
    Return data untuk dropdown filter:
    - departments (dari ABP Project yang sudah punya department)
    - fiscal_years (dari Fiscal Year ERPNext)
    """
    depts = frappe.db.sql("""
        SELECT DISTINCT department
        FROM `tabABP Project`
        WHERE department IS NOT NULL AND department != ''
        ORDER BY department ASC
    """, as_dict=True)

    fy_list = frappe.get_all(
        "Fiscal Year",
        fields=["name", "year_start_date", "year_end_date"],
        order_by="year_start_date desc",
        limit=10
    )

    return {
        "departments": [d.department for d in depts],
        "fiscal_years": fy_list,
    }


def _resolve_fy_dates(fiscal_year):
    """Return (start_date_str, end_date_str) untuk fiscal year tertentu."""
    if not fiscal_year:
        return None, None
    fy = frappe.get_value(
        "Fiscal Year", fiscal_year,
        ["year_start_date", "year_end_date"], as_dict=True
    )
    if not fy:
        return None, None
    return str(fy.year_start_date), str(fy.year_end_date)


def _get_project_names(department=None, fiscal_year=None, project=None):
    """
    Return list nama project yang lolos filter department + fiscal year.
    """
    if fiscal_year:
        start, end = _resolve_fy_dates(fiscal_year)
        if start and end:
            projects = frappe.db.sql("""
                SELECT name FROM `tabABP Project`
                WHERE status NOT IN ('Cancelled')
                {dept_filter}
                {proj_filter}
                AND (
                    (expected_start_date IS NULL OR expected_start_date <= %(end)s)
                    AND (expected_end_date IS NULL OR expected_end_date >= %(start)s)
                )
                ORDER BY project_name ASC
            """.format(
                dept_filter="AND department = %(dept)s" if department else "",
                proj_filter="AND name = %(proj)s"       if project    else "",
            ), {
                "start": start,
                "end":   end,
                "dept":  department or "",
                "proj":  project    or "",
            }, as_dict=True)
            return [p.name for p in projects]

    # No fiscal year filter — use standard frappe.get_all
    filters = {"status": ["not in", ["Cancelled"]]}
    if project:    filters["name"]       = project
    if department: filters["department"] = department

    projects = frappe.get_all("ABP Project", filters=filters, fields=["name"])
    return [p.name for p in projects]


# ─────────────────────────────────────────────────────────────────────────────
#  Gantt data
# ─────────────────────────────────────────────────────────────────────────────

@frappe.whitelist()
def get_gantt_data(project=None, department=None, fiscal_year=None):
    """
    Return tasks untuk Gantt Chart dengan support filter dept + fiscal year.
    """
    project_names = _get_project_names(department, fiscal_year, project)
    if not project_names:
        return []

    tasks = frappe.get_all(
        "ABP Task",
        filters={"project": ["in", project_names], "is_deleted": 0},
        fields=[
            "name", "title", "project", "status", "priority",
            "assigned_to", "due_date", "story_points", "task_type",
            "parent_task", "sprint", "estimated_hours", "actual_hours",
            "expected_start_date",
        ],
        order_by="project asc, expected_start_date asc, due_date asc"
    )

    # Fetch project meta as date fallback
    proj_meta = {}
    for pname in project_names:
        pm = frappe.get_value(
            "ABP Project", pname,
            ["expected_start_date", "expected_end_date", "project_name", "department"],
            as_dict=True
        )
        if pm:
            proj_meta[pname] = pm

    # today() and add_days() sudah diimport di atas — tidak ada import di dalam function
    today_str = str(today())

    result = []
    for t in tasks:
        pm    = proj_meta.get(t.project, {})
        start = str(t.expected_start_date or pm.get("expected_start_date") or today_str)
        end   = str(t.due_date or pm.get("expected_end_date") or add_days(today_str, 7))

        if end < start:
            end = str(add_days(start, 1))

        progress = _status_to_progress(t.status)
        if t.estimated_hours and t.actual_hours:
            progress = min(100, round(t.actual_hours / t.estimated_hours * 100))

        result.append({
            "id":           t.name,
            "name":         t.title,
            "project":      t.project,
            "project_name": pm.get("project_name", t.project),
            "department":   pm.get("department", ""),
            "start":        start,
            "end":          end,
            "progress":     progress,
            "dependencies": t.parent_task or "",
            "status":       t.status,
            "priority":     t.priority,
            "assigned_to":  t.assigned_to,
            "sprint":       t.sprint,
            "task_type":    t.task_type,
        })

    return result


def _status_to_progress(status):
    return {
        "Open": 0, "In Progress": 40,
        "In Review": 70, "Done": 100, "Cancelled": 0
    }.get(status, 0)


# ─────────────────────────────────────────────────────────────────────────────
#  Board data
# ─────────────────────────────────────────────────────────────────────────────

@frappe.whitelist()
def get_board_data(project=None, department=None, fiscal_year=None):
    """
    Kanban board data dengan support filter dept + fiscal year.
    """
    project_names = _get_project_names(department, fiscal_year, project)
    if not project_names:
        return {"columns": [], "projects": [], "project_names": []}

    # Kumpulkan kolom unik dari semua project
    col_order = {}
    col_color = {}
    for pname in project_names:
        cols = frappe.db.sql("""
            SELECT column_name, color, `order`
            FROM `tabABP Project Column`
            WHERE parent = %s
            ORDER BY `order` ASC
        """, pname, as_dict=True)
        for c in cols:
            if c.column_name not in col_order:
                col_order[c.column_name] = c.order
                col_color[c.column_name] = c.color

    sorted_cols = sorted(col_order.keys(), key=lambda k: col_order[k])

    columns = []
    for col_name in sorted_cols:
        tasks = frappe.get_all(
            "ABP Task",
            filters={
                "project":    ["in", project_names],
                "column":     col_name,
                "is_deleted": 0,
            },
            fields=[
                "name", "title", "status", "priority", "assigned_to",
                "due_date", "story_points", "task_type", "column",
                "order_idx", "project"
            ],
            order_by="order_idx asc"
        )
        columns.append({
            "column_name": col_name,
            "color":       col_color.get(col_name, "#007bff"),
            "order":       col_order[col_name],
            "tasks":       tasks,
        })

    projects_meta = frappe.get_all(
        "ABP Project",
        filters={"name": ["in", project_names]},
        fields=["name", "project_name", "status", "department"]
    )

    return {
        "columns":       columns,
        "projects":      projects_meta,
        "project_names": project_names,
    }


# ─────────────────────────────────────────────────────────────────────────────
#  List data
# ─────────────────────────────────────────────────────────────────────────────

@frappe.whitelist()
def get_list_data(project=None, department=None, fiscal_year=None,
                  status=None, priority=None, assignee=None, search=None):
    """
    List view data dengan support dept + fiscal year + task-level filters.
    """
    project_names = _get_project_names(department, fiscal_year, project)
    if not project_names:
        return {"projects": [], "total_tasks": 0}

    task_filters = {"project": ["in", project_names], "is_deleted": 0}
    if status:   task_filters["status"]      = status
    if priority: task_filters["priority"]    = priority
    if assignee: task_filters["assigned_to"] = assignee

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

    if search:
        q = search.lower()
        tasks = [
            t for t in tasks
            if q in (t.title or "").lower() or q in (t.name or "").lower()
        ]

    project_map = {}
    for t in tasks:
        project_map.setdefault(t.project, []).append(t)

    project_docs = frappe.get_all(
        "ABP Project",
        filters={"name": ["in", project_names]},
        fields=[
            "name", "project_name", "status", "priority",
            "expected_start_date", "expected_end_date",
            "project_manager", "department"
        ]
    )

    result = []
    for pd in project_docs:
        proj_tasks = project_map.get(pd.name, [])
        total      = len(proj_tasks)
        done       = sum(1 for t in proj_tasks if t.status == "Done")
        result.append({
            "project":      pd.name,
            "project_name": pd.project_name,
            "status":       pd.status,
            "priority":     pd.priority,
            "department":   pd.department or "",
            "manager":      pd.project_manager,
            "start_date":   str(pd.expected_start_date or ""),
            "end_date":     str(pd.expected_end_date or ""),
            "total_tasks":  total,
            "done_tasks":   done,
            "progress":     round(done / total * 100) if total else 0,
            "tasks":        proj_tasks,
        })

    return {"projects": result, "total_tasks": len(tasks)}

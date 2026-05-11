import frappe
from frappe.utils import getdate, get_first_day_of_week


# ─────────────────────────────────────────────────────────────────────────────
#  Shared helper — dipakai oleh gantt, board, list
# ─────────────────────────────────────────────────────────────────────────────

@frappe.whitelist()
def get_filter_meta():
    """
    Return semua data untuk mengisi dropdown filter:
    - departments (dari HR Department yang dipakai di ABP Project)
    - fiscal_years (dari Fiscal Year ERPNext)
    - projects    (setelah di-filter)
    """
    # Departments yang digunakan di project (bukan semua dept di HR)
    depts = frappe.db.sql("""
        SELECT DISTINCT department
        FROM `tabABP Project`
        WHERE department IS NOT NULL AND department != ''
        ORDER BY department ASC
    """, as_dict=True)

    # Fiscal Years dari ERPNext standard doctype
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
    """Return (start_date, end_date) string untuk fiscal year tertentu."""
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
    Jika project spesifik diberikan, langsung pakai itu (tapi tetap validasi dept).
    """
    filters = {"status": ["not in", ["Cancelled"]]}

    if project:
        filters["name"] = project

    if department:
        filters["department"] = department

    if fiscal_year:
        start, end = _resolve_fy_dates(fiscal_year)
        if start and end:
            # Project yang overlap dengan fiscal year
            # (expected_start_date <= fy_end) AND (expected_end_date >= fy_start)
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
                proj_filter="AND name = %(proj)s" if project else "",
            ), {
                "start": start, "end": end,
                "dept":  department or "",
                "proj":  project or "",
            }, as_dict=True)
            return [p.name for p in projects]

    projects = frappe.get_all("ABP Project", filters=filters, fields=["name"])
    return [p.name for p in projects]


# ─────────────────────────────────────────────────────────────────────────────
#  Gantt data (update dari versi sebelumnya)
# ─────────────────────────────────────────────────────────────────────────────

@frappe.whitelist()
def get_gantt_data(project=None, department=None, fiscal_year=None):
    """
    Return tasks untuk Gantt Chart.
    Mendukung filter department + fiscal year di atas filter project.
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

    # Fetch project dates as fallback
    proj_dates = {}
    for pname in project_names:
        pd = frappe.get_value(
            "ABP Project", pname,
            ["expected_start_date", "expected_end_date", "project_name", "department"],
            as_dict=True
        )
        if pd:
            proj_dates[pname] = pd

    import frappe.utils
    today = str(frappe.utils.today())

    result = []
    for t in tasks:
        pd   = proj_dates.get(t.project, {})
        start = str(t.expected_start_date or pd.get("expected_start_date") or today)
        end   = str(t.due_date or pd.get("expected_end_date") or
                    frappe.utils.add_days(today, 7))
        if end < start:
            end = frappe.utils.add_days(start, 1)

        progress = _status_to_progress(t.status)
        if t.estimated_hours and t.actual_hours:
            progress = min(100, round(t.actual_hours / t.estimated_hours * 100))

        result.append({
            "id":          t.name,
            "name":        t.title,
            "project":     t.project,
            "project_name": pd.get("project_name", t.project),
            "department":  pd.get("department", ""),
            "start":       start,
            "end":         end,
            "progress":    progress,
            "dependencies": t.parent_task or "",
            "status":      t.status,
            "priority":    t.priority,
            "assigned_to": t.assigned_to,
            "sprint":      t.sprint,
            "task_type":   t.task_type,
        })

    return result


def _status_to_progress(status):
    return {"Open":0,"In Progress":40,"In Review":70,"Done":100,"Cancelled":0}.get(status, 0)


# ─────────────────────────────────────────────────────────────────────────────
#  Board data
# ─────────────────────────────────────────────────────────────────────────────

@frappe.whitelist()
def get_board_data(project=None, department=None, fiscal_year=None):
    """
    Versi get_project_board_data yang mendukung department + fiscal_year filter.
    Jika tidak ada project spesifik, gabungkan semua project yang lolos filter.
    """
    project_names = _get_project_names(department, fiscal_year, project)
    if not project_names:
        return {"columns": [], "projects": []}

    # Kumpulkan semua kolom unik dari semua project
    # Pakai ordered set agar urutan tetap logis
    col_order = {}   # column_name → order (ambil min)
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

    # Tasks per column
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
                "name","title","status","priority","assigned_to",
                "due_date","story_points","task_type","column",
                "order_idx","project"
            ],
            order_by="order_idx asc"
        )
        columns.append({
            "column_name": col_name,
            "color":       col_color.get(col_name, "#007bff"),
            "order":       col_order[col_name],
            "tasks":       tasks,
        })

    # Project meta
    projects_meta = frappe.get_all(
        "ABP Project",
        filters={"name": ["in", project_names]},
        fields=["name", "project_name", "status", "department"]
    )

    return {
        "columns":  columns,
        "projects": projects_meta,
        "project_names": project_names,
    }


# ─────────────────────────────────────────────────────────────────────────────
#  List data
# ─────────────────────────────────────────────────────────────────────────────

@frappe.whitelist()
def get_list_data(project=None, department=None, fiscal_year=None,
                  status=None, priority=None, assignee=None, search=None):
    """
    List view data dengan support department + fiscal_year.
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
            "name","title","project","column","status","priority",
            "task_type","assigned_to","due_date","story_points",
            "estimated_hours","actual_hours","sprint","parent_task",
            "creation","modified"
        ],
        order_by="project asc, modified desc",
        limit=500
    )

    if search:
        q = search.lower()
        tasks = [t for t in tasks if q in (t.title or "").lower() or q in (t.name or "").lower()]

    # Group by project
    project_map = {}
    for t in tasks:
        project_map.setdefault(t.project, []).append(t)

    project_docs = frappe.get_all(
        "ABP Project",
        filters={"name": ["in", project_names]},
        fields=["name","project_name","status","priority",
                "expected_start_date","expected_end_date",
                "project_manager","department"]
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
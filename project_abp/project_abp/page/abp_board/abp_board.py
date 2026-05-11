import frappe


def get_context(context):
    context.projects = frappe.get_all(
        "ABP Project",
        filters={"status": ["not in", ["Completed", "Cancelled"]]},
        fields=["name", "project_name", "status"]
    )

import frappe


def after_install():
    """Run after app installation."""
    create_default_roles()
    frappe.db.commit()
    print("Project ABP installed successfully!")


def create_default_roles():
    """Create Project Manager role if it doesn't exist."""
    if not frappe.db.exists("Role", "Project Manager"):
        role = frappe.new_doc("Role")
        role.role_name = "Project Manager"
        role.desk_access = 1
        role.insert(ignore_permissions=True)
        print("Created role: Project Manager")
    else:
        print("Role 'Project Manager' already exists. Skipping.")

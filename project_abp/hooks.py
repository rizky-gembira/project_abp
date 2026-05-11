app_name = "project_abp"
app_title = "Project Abp"
app_publisher = "IT Gembira"
app_description = "Project ABP Gembira"
app_email = "itechgembira@gmail.com"
app_license = "MIT"


# App version
__version__ = '0.0.1'

# Includes in <head>
app_include_css = [
    "/assets/project_abp/css/project_abp.css",
    "/assets/project_abp/css/abp_v2.css",
    "/assets/project_abp/css/abp_filter_bar.css",
    "/assets/project_abp/css/abp_filter_additions.css",
]
app_include_js = [
    "/assets/project_abp/js/project_abp.js",
    "/assets/project_abp/js/abp_time_log.js",
    "/assets/project_abp/js/abp_filter_bar.js", 
]

# Fixtures (to export with bench export-fixtures)
fixtures = [
    {
        "doctype": "Custom Field",
        "filters": [["module", "=", "Project ABP"]]
    }
]

# DocType permissions
# doc_events = {}

# Scheduled tasks
# scheduler_events = {}

# On app install
# before_install = "project_abp.install.before_install"
after_install = "project_abp.install.after_install"

# Home Pages
# home_page = "login"

# Website user home page
# website_user_home_page = "login"

# Permission evaluation
# permission_query_conditions = {}

# Document Events
doc_events = {
    "ABP Task": {
        "on_update": "project_abp.project_abp.doctype.abp_task.abp_task.on_update",
    }
}

# Includes in <head>
# ------------------

# include js, css files in header of desk.html
# app_include_css = "/assets/project_abp/css/project_abp.css"
# app_include_js = "/assets/project_abp/js/project_abp.js"

# include js, css files in header of web template
# web_include_css = "/assets/project_abp/css/project_abp.css"
# web_include_js = "/assets/project_abp/js/project_abp.js"

# include custom scss in every website theme (without file extension ".scss")
# website_theme_scss = "project_abp/public/scss/website"

# include js, css files in header of web form
# webform_include_js = {"doctype": "public/js/doctype.js"}
# webform_include_css = {"doctype": "public/css/doctype.css"}

# include js in page
# page_js = {"page" : "public/js/file.js"}

# include js in doctype views
# doctype_js = {"doctype" : "public/js/doctype.js"}
# doctype_list_js = {"doctype" : "public/js/doctype_list.js"}
# doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# Home Pages
# ----------

# application home page (will override Website Settings)
# home_page = "login"

# website user home page (by Role)
# role_home_page = {
# 	"Role": "home_page"
# }

# Generators
# ----------

# automatically create page for each record of this doctype
# website_generators = ["Web Page"]

# Jinja
# ----------

# add methods and filters to jinja environment
# jinja = {
# 	"methods": "project_abp.utils.jinja_methods",
# 	"filters": "project_abp.utils.jinja_filters"
# }

# Installation
# ------------

# before_install = "project_abp.install.before_install"
# after_install = "project_abp.install.after_install"

# Uninstallation
# ------------

# before_uninstall = "project_abp.uninstall.before_uninstall"
# after_uninstall = "project_abp.uninstall.after_uninstall"

# Integration Setup
# ------------------
# To set up dependencies/integrations with other apps
# Name of the app being installed is passed as an argument

# before_app_install = "project_abp.utils.before_app_install"
# after_app_install = "project_abp.utils.after_app_install"

# Integration Cleanup
# -------------------
# To clean up dependencies/integrations with other apps
# Name of the app being uninstalled is passed as an argument

# before_app_uninstall = "project_abp.utils.before_app_uninstall"
# after_app_uninstall = "project_abp.utils.after_app_uninstall"

# Desk Notifications
# ------------------
# See frappe.core.notifications.get_notification_config

# notification_config = "project_abp.notifications.get_notification_config"

# Permissions
# -----------
# Permissions evaluated in scripted ways

# permission_query_conditions = {
# 	"Event": "frappe.desk.doctype.event.event.get_permission_query_conditions",
# }
#
# has_permission = {
# 	"Event": "frappe.desk.doctype.event.event.has_permission",
# }

# DocType Class
# ---------------
# Override standard doctype classes

# override_doctype_class = {
# 	"ToDo": "custom_app.overrides.CustomToDo"
# }

# Document Events
# ---------------
# Hook on document methods and events

# doc_events = {
# 	"*": {
# 		"on_update": "method",
# 		"on_cancel": "method",
# 		"on_trash": "method"
# 	}
# }

# Scheduled Tasks
# ---------------

# scheduler_events = {
# 	"all": [
# 		"project_abp.tasks.all"
# 	],
# 	"daily": [
# 		"project_abp.tasks.daily"
# 	],
# 	"hourly": [
# 		"project_abp.tasks.hourly"
# 	],
# 	"weekly": [
# 		"project_abp.tasks.weekly"
# 	],
# 	"monthly": [
# 		"project_abp.tasks.monthly"
# 	],
# }

# Testing
# -------

# before_tests = "project_abp.install.before_tests"

# Overriding Methods
# ------------------------------
#
# override_whitelisted_methods = {
# 	"frappe.desk.doctype.event.event.get_events": "project_abp.event.get_events"
# }
#
# each overriding function accepts a `data` argument;
# generated from the base implementation of the doctype dashboard,
# along with any modifications made in other Frappe apps
# override_doctype_dashboards = {
# 	"Task": "project_abp.task.get_dashboard_data"
# }

# exempt linked doctypes from being automatically cancelled
#
# auto_cancel_exempted_doctypes = ["Auto Repeat"]

# Ignore links to specified DocTypes when deleting documents
# -----------------------------------------------------------

# ignore_links_on_delete = ["Communication", "ToDo"]

# Request Events
# ----------------
# before_request = ["project_abp.utils.before_request"]
# after_request = ["project_abp.utils.after_request"]

# Job Events
# ----------
# before_job = ["project_abp.utils.before_job"]
# after_job = ["project_abp.utils.after_job"]

# User Data Protection
# --------------------

# user_data_fields = [
# 	{
# 		"doctype": "{doctype_1}",
# 		"filter_by": "{filter_by}",
# 		"redact_fields": ["{field_1}", "{field_2}"],
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_2}",
# 		"filter_by": "{filter_by}",
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_3}",
# 		"strict": False,
# 	},
# 	{
# 		"doctype": "{doctype_4}"
# 	}
# ]

# Authentication and authorization
# --------------------------------

# auth_hooks = [
# 	"project_abp.auth.validate"
# ]

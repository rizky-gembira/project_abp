// Project ABP — Global JS Utilities
// Loaded via hooks.py app_include_js

frappe.provide("frappe.abp");

frappe.abp = {
    priority_color: function (priority) {
        const map = {
            Critical: "#dc3545",
            Urgent:   "#fd7e14",
            High:     "#ffc107",
            Medium:   "#17a2b8",
            Low:      "#6c757d",
            Lowest:   "#adb5bd",
        };
        return map[priority] || "#6c757d";
    },

    task_type_icon: function (type) {
        const map = {
            Bug:         "🐛",
            Story:       "📖",
            Epic:        "⚡",
            Improvement: "✨",
            Task:        "✅",
        };
        return map[type] || "✅";
    },

    open_board: function (project) {
        frappe.set_route("abp-board");
        // Wait for page to load then set project
        setTimeout(() => {
            if (frappe.abp_board && frappe.abp_board.project_selector) {
                frappe.abp_board.project_selector.set_value(project);
            }
        }, 500);
    },
};

// Add "Open Board" shortcut in ABP Project form
frappe.ui.form.on("ABP Project", {
    refresh: function (frm) {
        if (!frm.is_new()) {
            frm.add_custom_button(__("Open Board"), function () {
                frappe.abp.open_board(frm.doc.name);
            }, __("View"));

            frm.add_custom_button(__("Tasks"), function () {
                frappe.set_route("List", "ABP Task", { project: frm.doc.name });
            }, __("View"));

            frm.add_custom_button(__("Sprints"), function () {
                frappe.set_route("List", "ABP Sprint", { project: frm.doc.name });
            }, __("View"));
        }
    },
});

// ABP Task form enhancements
frappe.ui.form.on("ABP Task", {
    refresh: function (frm) {
        // Colour priority indicator
        if (frm.doc.priority) {
            const color = frappe.abp.priority_color(frm.doc.priority);
            frm.page.set_indicator(frm.doc.priority, color);
        }

        if (!frm.is_new()) {
            frm.add_custom_button(__("Open Board"), function () {
                frappe.abp.open_board(frm.doc.project);
            }, __("View"));

            frm.add_custom_button(__("Add Sub-task"), function () {
                frappe.new_doc("ABP Task", {
                    project: frm.doc.project,
                    parent_task: frm.doc.name,
                    column: frm.doc.column,
                });
            });
        }
    },

    project: function (frm) {
        // Auto-fill column from first project column when project changes
        if (frm.doc.project && !frm.doc.column) {
            frappe.db.get_list("ABP Project Column", {
                parent: frm.doc.project,
                filters: {},
                fields: ["column_name", "order"],
                order_by: "order asc",
                limit: 1,
            }).then((rows) => {
                if (rows && rows.length) {
                    frm.set_value("column", rows[0].column_name);
                }
            });
        }
    },
});

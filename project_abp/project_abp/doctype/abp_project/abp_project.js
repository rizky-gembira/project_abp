frappe.ui.form.on('ABP Project', {
    refresh(frm) {
        if (!frm.doc.name) return;

        // =========================
        // GROUP: VIEW
        // =========================
        frm.add_custom_button('Board', () => {
            frappe.set_route('app', 'abp-board', {
                project: frm.doc.name
            });
        }, 'View');

        frm.add_custom_button('List', () => {
            frappe.set_route('app', 'abp-list', {
                project: frm.doc.name
            });
        }, 'View');

        frm.add_custom_button('Gantt', () => {
            frappe.set_route('app', 'abp-gantt', {
                project: frm.doc.name
            });
        }, 'View');
    }
});
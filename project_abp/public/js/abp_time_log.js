// ── ABP Time Log — Form & Task integration ───────────────────────────────────
// File: project_abp/public/js/abp_time_log.js
// Add this file and include via hooks.py app_include_js (or keep in one bundle)

frappe.ui.form.on("ABP Task", {
    refresh: function (frm) {
        if (frm.is_new()) return;

        // ── Timer section ────────────────────────────────────────────────────
        frm.add_custom_button(__("⏱ Start Timer"), function () {
            frappe.call({
                method: "project_abp.project_abp.doctype.abp_time_log.abp_time_log.start_timer",
                args: { task: frm.doc.name },
                callback: function (r) {
                    if (r.message) {
                        frappe.show_alert({ message: "Timer started!", indicator: "green" });
                        frappe.abp._running_timer = r.message;
                        frappe.abp._timer_start = Date.now();
                        frm.trigger("refresh");
                    }
                },
            });
        }, __("Time"));

        frm.add_custom_button(__("⏹ Stop Timer"), function () {
            const log_name = frappe.abp._running_timer;
            if (!log_name) {
                frappe.show_alert({ message: "No running timer found", indicator: "orange" });
                return;
            }
            frappe.prompt(
                [{ label: "Activity Note", fieldtype: "Small Text", fieldname: "note" }],
                function (vals) {
                    frappe.call({
                        method: "project_abp.project_abp.doctype.abp_time_log.abp_time_log.stop_timer",
                        args: { time_log_name: log_name, note: vals.note },
                        callback: function (r) {
                            if (r.message) {
                                frappe.show_alert({
                                    message: `Timer stopped — ${r.message.hours} hrs logged`,
                                    indicator: "blue",
                                });
                                frappe.abp._running_timer = null;
                                frm.reload_doc();
                            }
                        },
                    });
                },
                __("Stop Timer"),
                __("Save Log")
            );
        }, __("Time"));

        frm.add_custom_button(__("Log Time Manually"), function () {
            abp_show_manual_time_dialog(frm.doc.name);
        }, __("Time"));

        frm.add_custom_button(__("View Time Logs"), function () {
            abp_show_time_logs(frm.doc.name);
        }, __("Time"));
    },
});

// ── Manual time log dialog ───────────────────────────────────────────────────
function abp_show_manual_time_dialog(task_name) {
    const d = new frappe.ui.Dialog({
        title: __("Log Time"),
        fields: [
            { label: "From", fieldname: "from_time", fieldtype: "Datetime", reqd: 1,
              default: frappe.datetime.now_datetime() },
            { label: "To", fieldname: "to_time", fieldtype: "Datetime", reqd: 1 },
            { label: "Note / Activity", fieldname: "note", fieldtype: "Small Text" },
            { label: "Billable", fieldname: "billable", fieldtype: "Check" },
            { label: "Billing Rate (per hour)", fieldname: "billing_rate",
              fieldtype: "Currency", depends_on: "eval:doc.billable" },
        ],
        primary_action_label: __("Save"),
        primary_action: function (vals) {
            frappe.call({
                method: "frappe.client.insert",
                args: {
                    doc: {
                        doctype: "ABP Time Log",
                        task: task_name,
                        user: frappe.session.user,
                        ...vals,
                    },
                },
                callback: function (r) {
                    if (r.message) {
                        frappe.show_alert({ message: "Time logged!", indicator: "green" });
                        d.hide();
                    }
                },
            });
        },
    });
    d.show();
}

// ── Time log viewer (inline table) ──────────────────────────────────────────
function abp_show_time_logs(task_name) {
    frappe.call({
        method: "project_abp.project_abp.doctype.abp_time_log.abp_time_log.get_task_time_logs",
        args: { task: task_name },
        callback: function (r) {
            if (!r.message) return;
            const { logs, total_hours } = r.message;

            const rows = logs.map(l => `
                <tr>
                    <td>${frappe.utils.escape_html(l.user)}</td>
                    <td>${l.from_time || "-"}</td>
                    <td>${l.to_time || "<em>running</em>"}</td>
                    <td><strong>${l.hours || 0}</strong></td>
                    <td>${frappe.utils.escape_html(l.note || "")}</td>
                    <td>${l.billable ? "✅" : ""}</td>
                </tr>`).join("");

            const html = `
                <div style="overflow-x:auto">
                <table class="table table-bordered table-sm" style="font-size:12px">
                    <thead>
                        <tr>
                            <th>User</th><th>From</th><th>To</th>
                            <th>Hrs</th><th>Note</th><th>Billable</th>
                        </tr>
                    </thead>
                    <tbody>${rows || "<tr><td colspan=6 class='text-center text-muted'>No logs yet</td></tr>"}</tbody>
                    <tfoot>
                        <tr>
                            <td colspan="3" class="text-right"><strong>Total</strong></td>
                            <td><strong>${total_hours} hrs</strong></td>
                            <td colspan="2"></td>
                        </tr>
                    </tfoot>
                </table>
                </div>`;

            const d = new frappe.ui.Dialog({
                title: `Time Logs — ${task_name}`,
                fields: [{ fieldtype: "HTML", fieldname: "html_content" }],
            });
            d.fields_dict.html_content.$wrapper.html(html);
            d.show();
        },
    });
}

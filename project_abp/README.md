# Project ABP — ERPNext Project Tracking Module

Modul project tracking gaya **Trello/Jira** untuk ERPNext v14.

---

## Fitur Utama

- 📋 **Kanban Board** — drag & drop task antar kolom
- 🎯 **Custom Columns** — setiap project punya kolom sendiri (Backlog, To Do, In Progress, Review, Done)
- 🗓️ **Sprint Management** — buat dan kelola sprint, validasi hanya 1 sprint aktif
- 👥 **Team Management** — assign member ke project dengan role (Manager/Member/Viewer)
- 🏷️ **Task Types** — Task, Bug, Story, Epic, Improvement
- ⚡ **Priority Levels** — Lowest, Low, Medium, High, Urgent, Critical
- ✅ **Checklists** — sub-checklist dalam setiap task
- 💬 **Comments** — komentar menggunakan Frappe Comment system
- ⏱️ **Story Points & Hours** — estimasi dan tracking waktu
- 🔗 **Sub-tasks** — task bisa punya parent task
- 🔴 **Realtime Updates** — board update otomatis via WebSocket

---

## Instalasi

### 1. Buat app (jika belum)
```bash
cd /home/frappe/frappe-bench
bench new-app project_abp
# Isi pertanyaan: title, publisher, dsb.
```

### 2. Copy file
Salin semua file dari repo ini ke dalam folder `apps/project_abp/`.

### 3. Install ke site
```bash
bench --site [nama-site] install-app project_abp
```

### 4. Build assets
```bash
bench build --app project_abp
bench --site [nama-site] migrate
```

### 5. Restart
```bash
bench restart
```

---

## Struktur File

```
project_abp/
├── hooks.py                          # Konfigurasi app
├── modules.txt                       # Nama module
├── install.py                        # Post-install setup
├── setup.py
├── requirements.txt
└── project_abp/
    ├── module.json
    ├── public/
    │   ├── css/project_abp.css       # Stylesheet Kanban Board
    │   └── js/project_abp.js         # Global JS + form customization
    ├── page/
    │   └── abp_board/
    │       ├── abp_board.json        # Page definition
    │       ├── abp_board.py          # Page context
    │       └── abp_board.js          # Kanban Board JS (drag & drop)
    └── doctype/
        ├── abp_project/              # Project utama
        │   ├── abp_project.json
        │   └── abp_project.py
        ├── abp_project_member/       # Child: anggota project
        ├── abp_project_column/       # Child: kolom kanban
        ├── abp_task/                 # Task/tiket
        │   ├── abp_task.json
        │   └── abp_task.py
        ├── abp_task_checklist/       # Child: checklist task
        └── abp_sprint/               # Sprint management
            ├── abp_sprint.json
            └── abp_sprint.py
```

---

## Cara Penggunaan

### Membuat Project
1. Buka **Project ABP > ABP Project > New**
2. Isi nama project, pilih company
3. Tambah anggota tim di tab **Team**
4. Kolom Kanban default otomatis dibuat: `Backlog → To Do → In Progress → In Review → Done`
5. Kustomisasi kolom sesuai kebutuhan

### Menggunakan Kanban Board
1. Buka menu **Project ABP > Project Board** atau klik tombol **Open Board** dari form Project
2. Pilih project di toolbar atas
3. **Drag & drop** task card untuk memindahkan antar kolom
4. Klik **+** di header kolom untuk quick-add task
5. Klik task card untuk membuka detail

### Membuat Sprint
1. Buka **Project ABP > ABP Sprint > New**
2. Pilih project, isi tanggal mulai & selesai
3. Set status ke **Active** untuk memulai sprint
4. Assign task ke sprint melalui form ABP Task

---

## Kustomisasi Lanjutan

### Menambah Kolom Custom
Edit ABP Project → tab **Board Columns** → tambah/hapus/ubah urutan kolom.

### Menambah Custom Field
Gunakan Frappe **Customize Form** untuk menambah field di ABP Task atau ABP Project.

### Menambah Role Permissions
Atur di **Setup > Role Permissions Manager** untuk doctype `ABP Project`, `ABP Task`, `ABP Sprint`.

---

## Pengembangan Selanjutnya (Roadmap)

- [ ] Gantt chart view
- [ ] Time log & timesheet integration
- [ ] Email notification saat task di-assign
- [ ] File attachment pada task
- [ ] Label/tag system
- [ ] Burndown chart untuk sprint
- [ ] Mobile-friendly board
- [ ] Export to PDF/Excel

---

## Requirements

- ERPNext v14
- Frappe v14
- Python 3.10+
- Node.js 16+

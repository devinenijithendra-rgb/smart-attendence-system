
// =============================================
// ATTENDEASE - SMART ATTENDANCE MANAGEMENT
// SUPABASE DATABASE CONNECTION
// =============================================

// 1. SUPABASE CONFIGURATION

const SUPABASE_URL = "https://gtudaangkqalqtkaajrb.supabase.co";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_tcat2rRYoBTUM-7RL5Urzg_yKqw52qK";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);


// 2. APPLICATION STATE

const today = (() => {
    const d = new Date();

    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
})();

let state = {
    students: [],
    records: {}
};

let currentStatuses = {};
let activeAttendanceDate = null;
let isSaving = false;


// 3. COMMON FUNCTIONS

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[c]));
}

function initials(name) {
    return String(name || "")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(x => x[0] || "")
        .join("")
        .toUpperCase();
}

function showToast(message) {
    const el = document.getElementById("toast");

    el.textContent = message;
    el.classList.add("show");

    setTimeout(() => {
        el.classList.remove("show");
    }, 3000);
}

function friendlyError(error) {
    if (error?.code === "23505") {
        return "Roll number already exists.";
    }

    return error?.message || "Something went wrong.";
}

function recordFor(date) {
    return state.records[date] || {};
}

function studentCell(student) {
    return `
        <div class="student-cell">
            <span class="student-avatar">
                ${escapeHtml(initials(student.name))}
            </span>
            ${escapeHtml(student.name)}
        </div>
    `;
}


// =============================================
// 4. SUPABASE BACKEND OPERATIONS
// =============================================

// GET ALL STUDENTS




async function fetchStudents() {

    const { data, error } = await supabaseClient
        .from("students")
        .select("id, name, roll, class_name, email");

    console.log("Students received from Supabase:", data);
    console.log("Student fetch error:", error);

    if (error) {
        throw error;
    }

    return (data || []).map(s => ({
        id: s.id,
        name: s.name,
        roll: s.roll,
        className: s.class_name,
        email: s.email || ""
    }));
}


// ADD STUDENT


async function createStudent(student) {

    const { data, error } = await supabaseClient
        .from("students")
        .insert([{
            name: student.name,
            roll: student.roll,
            class_name: student.className,
            email: student.email || null
        }])
        .select()
        .single();

    if (error) {
        throw error;
    }

    return data;
}


// UPDATE STUDENT

async function updateStudent(id, student) {

    const { data, error } = await supabaseClient
        .from("students")
        .update({
            name: student.name,
            roll: student.roll,
            class_name: student.className,
            email: student.email || null
        })
        .eq("id", id)
        .select()
        .single();

    if (error) throw error;

    return data;
}


// DELETE STUDENT

async function removeStudent(id) {

    const { error } = await supabaseClient
        .from("students")
        .delete()
        .eq("id", id);

    if (error) throw error;
}


// GET ATTENDANCE

async function fetchAttendance() {

    const { data, error } = await supabaseClient
        .from("attendance")
        .select("*")
        .order("attendance_date", {
            ascending: false
        });

    if (error) throw error;

    const records = {};

    (data || []).forEach(row => {

        if (!records[row.attendance_date]) {
            records[row.attendance_date] = {};
        }

        records[row.attendance_date][row.student_id] =
            row.status;
    });

    return records;
}


// SAVE ATTENDANCE

async function upsertAttendance(date, statuses) {

    const rows = Object.entries(statuses)
        .filter(([, status]) =>
            status === "Present" || status === "Absent"
        )
        .map(([studentId, status]) => ({
            student_id: studentId,
            attendance_date: date,
            status: status
        }));

    if (rows.length === 0) {
        throw new Error("Mark attendance first.");
    }

    const { error } = await supabaseClient
        .from("attendance")
        .upsert(rows, {
            onConflict: "student_id,attendance_date"
        });

    if (error) throw error;
}


// LOAD DATABASE


async function refreshDatabase() {

    // First load students
    const students = await fetchStudents();

    state.students = students;

    // Display students immediately
    renderStudents();

    // Then load attendance separately
    try {
        state.records = await fetchAttendance();
    } catch (error) {
        console.error("Attendance loading error:", error);
        showToast("Students loaded, but attendance could not be loaded.");
    }

    // Refresh other sections
    renderAttendance(true);
    renderReports();
    renderDashboard();

    console.log("Students loaded:", state.students);
}


// =============================================
// 5. NAVIGATION
// =============================================

function go(view) {

    document.querySelectorAll(".view").forEach(section => {
        section.classList.toggle(
            "active",
            section.id === view
        );
    });

    document.querySelectorAll(".nav-link").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.view === view
        );
    });

    const titles = {
        dashboard: "Dashboard",
        attendance: "Mark Attendance",
        students: "Students",
        reports: "Reports"
    };

    document.getElementById("pageTitle").textContent =
        titles[view] || "Dashboard";

    if (view === "dashboard") renderDashboard();
    if (view === "attendance") renderAttendance();
    if (view === "students") renderStudents();
    if (view === "reports") renderReports();
}

document.querySelectorAll(".nav-link").forEach(button => {
    button.addEventListener("click", () => {
        go(button.dataset.view);
    });
});

document.querySelectorAll("[data-goto]").forEach(button => {
    button.addEventListener("click", () => {
        go(button.dataset.goto);
    });
});


// =============================================
// 6. CLASS FILTERS
// =============================================

function fillClassFilters() {

    const classes = [
        ...new Set(
            state.students.map(s => s.className).filter(Boolean)
        )
    ].sort();

    ["classFilter", "studentClassFilter"].forEach(id => {

        const select = document.getElementById(id);
        const previous = select.value || "All";

        select.innerHTML =
            '<option value="All">All classes</option>' +
            classes.map(c =>
                `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
            ).join("");

        select.value = classes.includes(previous)
            ? previous
            : "All";
    });
}


// =============================================
// 7. DASHBOARD
// =============================================

function renderDashboard() {

    const students = state.students;
    const records = recordFor(today);

    const present = students.filter(s =>
        records[s.id] === "Present"
    ).length;

    const absent = students.filter(s =>
        records[s.id] === "Absent"
    ).length;

    const marked = present + absent;

    const rate = students.length
        ? Math.round((present / students.length) * 100)
        : 0;

    document.getElementById("totalStudents").textContent =
        students.length;

    document.getElementById("presentToday").textContent =
        present;

    document.getElementById("absentToday").textContent =
        absent;

    document.getElementById("attendanceRate").textContent =
        rate + "%";

    document.getElementById("progressText").textContent =
        rate + "%";

    document.getElementById("progressBar").style.width =
        rate + "%";

    document.getElementById("summaryNote").textContent =
        marked === 0
            ? "Start by marking attendance for your class."
            : `${marked} of ${students.length} students have a recorded status today.`;

    document.getElementById("recentStudents").innerHTML =
        [...students].slice(-5).reverse().map(s => `
            <tr>
                <td>${studentCell(s)}</td>
                <td>${escapeHtml(s.roll)}</td>
                <td>${escapeHtml(s.className)}</td>
                <td>${escapeHtml(s.email || "—")}</td>
            </tr>
        `).join("") ||
        '<tr><td colspan="4">No students registered yet.</td></tr>';
}


// =============================================
// 8. ATTENDANCE MANAGEMENT
// =============================================

function renderAttendance(forceReload = false) {

    fillClassFilters();

    const date =
        document.getElementById("attendanceDate").value || today;

    if (forceReload || activeAttendanceDate !== date) {

        currentStatuses = {
            ...recordFor(date)
        };

        activeAttendanceDate = date;
    }

    const search = document
        .getElementById("attendanceSearch")
        .value.toLowerCase();

    const selectedClass =
        document.getElementById("classFilter").value;

    const students = state.students.filter(s => {

        const matchesClass =
            selectedClass === "All" ||
            s.className === selectedClass;

        const matchesSearch =
            `${s.name} ${s.roll}`.toLowerCase().includes(search);

        return matchesClass && matchesSearch;
    });

    document.getElementById("attendanceRows").innerHTML =
        students.map(s => {

            const status = currentStatuses[s.id] || "";

            return `
                <tr>
                    <td>${studentCell(s)}</td>
                    <td>${escapeHtml(s.roll)}</td>
                    <td>${escapeHtml(s.className)}</td>

                    <td>
                        <div class="status-buttons">

                            <button type="button"
                                class="status-btn ${
                                    status === "Present"
                                        ? "selected present"
                                        : ""
                                }"
                                data-status="Present"
                                data-id="${escapeHtml(s.id)}">
                                Present
                            </button>

                            <button type="button"
                                class="status-btn ${
                                    status === "Absent"
                                        ? "selected absent"
                                        : ""
                                }"
                                data-status="Absent"
                                data-id="${escapeHtml(s.id)}">
                                Absent
                            </button>

                        </div>
                    </td>
                </tr>
            `;
        }).join("");

    document.getElementById("attendanceEmpty")
        .classList.toggle("hidden", students.length > 0);

    updateAttendanceCounts();
}


function updateAttendanceCounts() {

    const selectedClass =
        document.getElementById("classFilter").value;

    const students = state.students.filter(s =>
        selectedClass === "All" ||
        s.className === selectedClass
    );

    const present = students.filter(s =>
        currentStatuses[s.id] === "Present"
    ).length;

    const absent = students.filter(s =>
        currentStatuses[s.id] === "Absent"
    ).length;

    document.getElementById("markedPresent").textContent =
        present + " Present";

    document.getElementById("markedAbsent").textContent =
        absent + " Absent";

    document.getElementById("unmarkedCount").textContent =
        (students.length - present - absent) + " Not marked";
}


// SELECT ATTENDANCE STATUS

document.getElementById("attendanceRows")
    .addEventListener("click", event => {

        const button = event.target.closest("[data-status]");

        if (!button) return;

        currentStatuses[button.dataset.id] =
            button.dataset.status;

        renderAttendance();
    });


// ATTENDANCE DATE

document.getElementById("attendanceDate")
    .addEventListener("change", () => {
        renderAttendance(true);
    });


// ATTENDANCE SEARCH

document.getElementById("attendanceSearch")
    .addEventListener("input", () => {
        renderAttendance();
    });


// CLASS FILTER

document.getElementById("classFilter")
    .addEventListener("change", () => {
        renderAttendance();
    });


// MARK ALL PRESENT

document.getElementById("allPresent")
    .addEventListener("click", () => {

        const selectedClass =
            document.getElementById("classFilter").value;

        state.students
            .filter(s =>
                selectedClass === "All" ||
                s.className === selectedClass
            )
            .forEach(s => {
                currentStatuses[s.id] = "Present";
            });

        renderAttendance();

        showToast("Selected students marked present. Save attendance to store them.");
    });


// SAVE ATTENDANCE TO SUPABASE

document.getElementById("saveAttendance")
    .addEventListener("click", async () => {

        if (isSaving) return;

        const date =
            document.getElementById("attendanceDate").value;

        if (!date) {
            return showToast("Please choose a date.");
        }

        isSaving = true;

        const button =
            document.getElementById("saveAttendance");

        button.disabled = true;

        try {

            await upsertAttendance(date, currentStatuses);

            state.records[date] = {
                ...recordFor(date),
                ...currentStatuses
            };

            renderAttendance(true);
            renderDashboard();
            renderReports();

            showToast("Attendance saved successfully!");

        } catch (error) {

            console.error(error);
            showToast(friendlyError(error));

        } finally {

            isSaving = false;
            button.disabled = false;
        }
    });


// =============================================
// 9. STUDENT MANAGEMENT
// =============================================

function renderStudents() {

    fillClassFilters();

    const search = document
        .getElementById("studentSearch")
        .value.toLowerCase();

    const selectedClass =
        document.getElementById("studentClassFilter").value;

    const students = state.students.filter(s => {

        const matchesClass =
            selectedClass === "All" ||
            s.className === selectedClass;

        const matchesSearch =
            `${s.name} ${s.roll} ${s.email}`
                .toLowerCase()
                .includes(search);

        return matchesClass && matchesSearch;
    });

    document.getElementById("studentRows").innerHTML =
        students.map(s => `
            <tr>

                <td>${studentCell(s)}</td>

                <td>${escapeHtml(s.roll)}</td>

                <td>${escapeHtml(s.className)}</td>

                <td>${escapeHtml(s.email || "—")}</td>

                <td>
                    <button type="button"
                        class="action-link"
                        data-edit="${escapeHtml(s.id)}">
                        Edit
                    </button>

                    <button type="button"
                        class="action-link delete-link"
                        data-delete="${escapeHtml(s.id)}">
                        Delete
                    </button>
                </td>

            </tr>
        `).join("");

    document.getElementById("studentsEmpty")
        .classList.toggle("hidden", students.length > 0);

    document.getElementById("studentCount").textContent =
        `${students.length} students`;
}


// STUDENT SEARCH

document.getElementById("studentSearch")
    .addEventListener("input", renderStudents);


// STUDENT CLASS FILTER

document.getElementById("studentClassFilter")
    .addEventListener("change", renderStudents);


// OPEN ADD STUDENT MODAL

function openModal(student = null) {

    document.getElementById("studentForm").reset();

    document.getElementById("editStudentId").value =
        student?.id || "";

    document.getElementById("modalTitle").textContent =
        student ? "Edit student" : "Add student";

    if (student) {

        document.getElementById("studentName").value =
            student.name;

        document.getElementById("studentRoll").value =
            student.roll;

        document.getElementById("studentClass").value =
            student.className;

        document.getElementById("studentEmail").value =
            student.email || "";
    }

    document.getElementById("studentModal")
        .classList.remove("hidden");
}


// CLOSE MODAL

function closeModal() {

    document.getElementById("studentModal")
        .classList.add("hidden");
}

document.getElementById("openStudentModal")
    .addEventListener("click", () => openModal());

document.getElementById("closeModal")
    .addEventListener("click", closeModal);

document.getElementById("cancelModal")
    .addEventListener("click", closeModal);

document.getElementById("studentModal")
    .addEventListener("click", event => {

        if (event.target.id === "studentModal") {
            closeModal();
        }
    });


// ADD OR UPDATE STUDENT

document.getElementById("studentForm")
    .addEventListener("submit", async event => {

        event.preventDefault();

        const id =
            document.getElementById("editStudentId").value;

        const student = {

            name: document.getElementById("studentName")
                .value.trim(),

            roll: document.getElementById("studentRoll")
                .value.trim(),

            className: document.getElementById("studentClass")
                .value.trim(),

            email: document.getElementById("studentEmail")
                .value.trim()
        };

        if (!student.name || !student.roll || !student.className) {
            return showToast("Please fill all required fields.");
        }

        const duplicate = state.students.some(s =>
            s.roll.toLowerCase() === student.roll.toLowerCase() &&
            s.id !== id
        );

        if (duplicate) {
            return showToast("Roll number already exists.");
        }

        const submitButton = event.submitter;

        if (submitButton) {
            submitButton.disabled = true;
        }

        try {

            if (id) {
                await updateStudent(id, student);
            } else {
                await createStudent(student);
            }

            closeModal();

            await refreshDatabase();

            showToast(
                id
                    ? "Student updated successfully!"
                    : "Student added successfully!"
            );

        } catch (error) {

            console.error(error);
            showToast(friendlyError(error));

        } finally {

            if (submitButton) {
                submitButton.disabled = false;
            }
        }
    });


// EDIT AND DELETE STUDENT

document.getElementById("studentRows")
    .addEventListener("click", async event => {

        const edit = event.target.closest("[data-edit]");
        const del = event.target.closest("[data-delete]");

        if (edit) {

            const student = state.students.find(
                s => s.id === edit.dataset.edit
            );

            if (student) {
                openModal(student);
            }
        }

        if (del) {

            const id = del.dataset.delete;

            const student = state.students.find(
                s => s.id === id
            );

            if (!student) return;

            if (!confirm(
                `Delete ${student.name}? Their attendance history will also be deleted.`
            )) return;

            try {

                await removeStudent(id);

                await refreshDatabase();

                showToast("Student deleted successfully!");

            } catch (error) {

                console.error(error);
                showToast(friendlyError(error));
            }
        }
    });


// =============================================
// 10. ATTENDANCE REPORTS
// =============================================

function renderReports() {

    const dates = Object.keys(state.records)
        .sort()
        .reverse();

    const allRecords = dates.flatMap(date =>

        state.students
            .filter(s => state.records[date][s.id])
            .map(s => ({
                date: date,
                student: s,
                status: state.records[date][s.id]
            }))
    );

    const selectedDate =
        document.getElementById("reportDateFilter").value;

    const filtered = allRecords.filter(record =>
        !selectedDate || record.date === selectedDate
    );

    let total = 0;
    let present = 0;

    dates.forEach(date => {

        Object.values(state.records[date]).forEach(status => {

            total++;

            if (status === "Present") {
                present++;
            }
        });
    });

    document.getElementById("totalSessions").textContent =
        dates.length;

    document.getElementById("averageRate").textContent =
        (total ? Math.round(present / total * 100) : 0) + "%";

    document.getElementById("trackedStudents").textContent =
        state.students.length;

    document.getElementById("reportRows").innerHTML =
        filtered.map(record => `
            <tr>

                <td>${escapeHtml(record.date)}</td>

                <td>${studentCell(record.student)}</td>

                <td>${escapeHtml(record.student.roll)}</td>

                <td>${escapeHtml(record.student.className)}</td>

                <td>
                    <span class="status-pill ${
                        record.status === "Present"
                            ? "status-present"
                            : "status-absent"
                    }">
                        ${escapeHtml(record.status)}
                    </span>
                </td>

            </tr>
        `).join("");

    document.getElementById("reportsEmpty")
        .classList.toggle("hidden", filtered.length > 0);
}


// REPORT DATE FILTER

document.getElementById("reportDateFilter")
    .addEventListener("change", renderReports);


// =============================================
// 11. EXPORT ATTENDANCE REPORT TO CSV
// =============================================

document.getElementById("exportCsv")
    .addEventListener("click", () => {

        const rows = [[
            "Date",
            "Student Name",
            "Roll Number",
            "Class",
            "Status"
        ]];

        Object.keys(state.records).sort().forEach(date => {

            state.students.forEach(student => {

                const status =
                    state.records[date]?.[student.id];

                if (status) {

                    rows.push([
                        date,
                        student.name,
                        student.roll,
                        student.className,
                        status
                    ]);
                }
            });
        });

        if (rows.length === 1) {
            return showToast("No attendance records available.");
        }

        const csv = rows.map(row =>
            row.map(value =>
                `"${String(value ?? "").replace(/"/g, '""')}"`
            ).join(",")
        ).join("\n");

        const blob = new Blob([csv], {
            type: "text/csv;charset=utf-8;"
        });

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;
        link.download = "attendance-report.csv";

        document.body.appendChild(link);

        link.click();
        link.remove();

        URL.revokeObjectURL(url);

        showToast("CSV report exported successfully!");
    });


// =============================================
// 12. RESET BUTTON
// =============================================

document.getElementById("resetData")
    .addEventListener("click", () => {

        showToast(
            "Cloud reset is disabled to prevent accidental deletion."
        );
    });


// =============================================
// 13. DATE DISPLAY
// =============================================

document.getElementById("todayLabel").textContent =
    new Date().toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric"
    });

document.getElementById("welcomeDate").textContent =
    new Date().toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long"
    });

document.getElementById("attendanceDate").value = today;


// =============================================
// 14. START APPLICATION
// =============================================

async function startApp() {

    try {

        await refreshDatabase();

        go("dashboard");

        console.log(
            "AttendEase connected to Supabase successfully!"
        );

    } catch (error) {

        console.error("Supabase connection error:", error);

        showToast(
            "Database connection failed. Check your Supabase URL, key, tables and RLS policies."
        );
    }
}

startApp();

import React, { useEffect, useMemo, useState } from "react";

const API = process.env.REACT_APP_API_URL || "https://datastraw-smart-roster-management-ca4a7.containers.snapdeploy.app/api";

const shortDate = (date) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short"
  });

const emptyEmployee = {
  name: "",
  email: "",
  podId: "P1",
  weeklyOff: "Sunday"
};

export default function App() {
  const [data, setData] = useState(null);
  const [roster, setRoster] = useState(null);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [view, setView] = useState("Company");
  const [filter, setFilter] = useState("All");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    try {
      const response = await fetch(`${API}/bootstrap`);
      if (!response.ok) throw new Error("Backend not responding");

      const result = await response.json();
      setData(result);
      setRoster(result.roster);
      setError("");
    } catch (err) {
      setError("Cannot connect to backend. Start the backend on port 5000.");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function generate() {
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`${API}/roster/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month })
      });

      const result = await response.json();

      if (!response.ok) throw new Error(result.error || "Roster generation failed.");

      setRoster(result);
      setNotice("Roster generated successfully.");
    } catch (err) {
      setError(err.message || "Roster generation failed. Check the backend.");
    } finally {
      setLoading(false);
    }
  }

  async function changeStatus(date, employeeId, status) {
    try {
      const response = await fetch(`${API}/roster/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, employeeId, status })
      });

      const result = await response.json();

      if (!response.ok) throw new Error(result.error || "Unable to update roster.");

      setRoster(result);
      setNotice("Roster status updated.");
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  async function refreshData() {
    const response = await fetch(`${API}/bootstrap`);
    if (!response.ok) throw new Error("Unable to refresh employee data.");

    const result = await response.json();
    setData(result);
    setRoster(result.roster);
  }

  const employees = data?.employees || [];
  const pods = data?.pods || [];
  const brands = data?.brands || [];
  const days = roster?.days || [];

  const visibleEmployees = useMemo(() => {
    if (!data) return [];

    if (filter === "All") return employees;

    if (view === "Pod") {
      return employees.filter((employee) => employee.podId === filter);
    }

    if (view === "Brand") {
      const brand = brands.find((item) => item.id === filter);
      const ids = data.assignments
        .filter((assignment) => assignment.brandId === brand?.id)
        .map((assignment) => assignment.employeeId);

      return employees.filter((employee) => ids.includes(employee.id));
    }

    return employees.filter((employee) => employee.id === filter);
  }, [filter, view, employees, brands, data]);

  const stats = useMemo(() => {
    const issueCount = roster?.validation?.issueCount || 0;

    const workCount = days.reduce(
      (total, day) =>
        total + day.assignments.filter((item) => item.status === "WORK").length,
      0
    );

    return {
      employees: employees.filter((employee) => employee.active !== false).length,
      brands: brands.length,
      workCount,
      issueCount
    };
  }, [roster, employees, brands, days]);

  if (!data) {
    return (
      <div className="loading">
        Loading Smart Roster…
        {error && <p>{error}</p>}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-mark">
          <span>DS</span>
          <div>
            <b>DataStraw</b>
            <small>OPERATIONS SUITE</small>
          </div>
        </div>

        <div className="side-label">WORKSPACE</div>

        {["Company", "Pod", "Brand", "Employee", "BrandManagement", "Assignments"].map((item) => (
          <button
            key={item}
            className={`nav-item ${view === item ? "active" : ""}`}
            onClick={() => {
              setView(item);
              setFilter("All");
              setError("");
              setNotice("");
            }}
          >
            ▦ <span>{item === "BrandManagement" ? "Brand Management" : item === "Assignments" ? "Employee Assignments" : `${item} View`}</span>
          </button>
        ))}

        <div className="sidebar-bottom">
          <div className="avatar">OM</div>
          <div>
            <b>Operations Manager</b>
            <small>Roster administrator</small>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <div className="eyebrow">OPERATIONS / ROSTER PLANNING</div>
            <h1>Smart Roster Management</h1>
          </div>

          <div className="top-actions">
            <span className="live-dot">● Demo workspace</span>
            <div className="avatar">OM</div>
          </div>
        </header>

        {error && <div className="alert error">{error}</div>}
        {notice && <div className="alert success-alert">{notice}</div>}

        {view === "Employee" ? (
          <EmployeeManagement
            employees={employees}
            pods={pods}
            onRefresh={refreshData}
            onError={setError}
            onNotice={setNotice}
          />
        ) : view === "BrandManagement" ? (
          <BrandManagement
            employees={employees}
            pods={pods}
            brands={brands}
            data={data}
            onRefresh={refreshData}
            onError={setError}
            onNotice={setNotice}
          />
        ) : view === "Assignments" ? (
          <AssignmentManagement
            employees={employees}
            brands={brands}
            pods={pods}
            data={data}
            onRefresh={refreshData}
            onError={setError}
            onNotice={setNotice}
          />
        ) : (
          <RosterDashboard
            month={month}
            setMonth={setMonth}
            generate={generate}
            loading={loading}
            view={view}
            setView={setView}
            filter={filter}
            setFilter={setFilter}
            employees={employees}
            pods={pods}
            brands={brands}
            data={data}
            roster={roster}
            days={days}
            visibleEmployees={visibleEmployees}
            stats={stats}
            changeStatus={changeStatus}
          />
        )}
      </main>
    </div>
  );
}

// ======================================================
// EMPLOYEE MANAGEMENT
// ======================================================

function EmployeeManagement({
  employees,
  pods,
  onRefresh,
  onError,
  onNotice
}) {
  const [search, setSearch] = useState("");
  const [podFilter, setPodFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyEmployee);

  const filteredEmployees = useMemo(() => {
    const term = search.trim().toLowerCase();

    return employees.filter((employee) => {
      const matchesSearch =
        employee.name.toLowerCase().includes(term) ||
        employee.email.toLowerCase().includes(term) ||
        employee.id.toLowerCase().includes(term);

      const matchesPod =
        podFilter === "All" || employee.podId === podFilter;

      const matchesStatus =
        statusFilter === "All" ||
        (statusFilter === "Active" && employee.active !== false) ||
        (statusFilter === "Inactive" && employee.active === false);

      return matchesSearch && matchesPod && matchesStatus;
    });
  }, [employees, search, podFilter, statusFilter]);

  const activeCount = employees.filter(
    (employee) => employee.active !== false
  ).length;

  const inactiveCount = employees.length - activeCount;

  function openAddForm() {
    setEditingId(null);
    setForm({
      ...emptyEmployee,
      podId: pods[0]?.id || "P1"
    });
    setShowForm(true);
    onError("");
  }

  function openEditForm(employee) {
    setEditingId(employee.id);
    setForm({
      name: employee.name,
      email: employee.email,
      podId: employee.podId,
      weeklyOff: employee.weeklyOff
    });
    setShowForm(true);
    onError("");
  }

  function updateField(field, value) {
    setForm((previous) => ({
      ...previous,
      [field]: value
    }));
  }

  async function saveEmployee(event) {
    event.preventDefault();
    setSaving(true);
    onError("");
    onNotice("");

    try {
      const isEditing = Boolean(editingId);

      const url = isEditing
        ? `${API}/employees/${editingId}`
        : `${API}/employees`;

      const response = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to save employee.");
      }

      await onRefresh();

      setShowForm(false);
      setEditingId(null);
      setForm(emptyEmployee);

      onNotice(
        isEditing
          ? "Employee updated successfully."
          : "Employee added successfully."
      );
    } catch (err) {
      onError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(employee) {
    const nextStatus = employee.active === false;

    const confirmed = window.confirm(
      `${nextStatus ? "Activate" : "Deactivate"} ${employee.name}?`
    );

    if (!confirmed) return;

    onError("");
    onNotice("");

    try {
      const response = await fetch(
        `${API}/employees/${employee.id}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: nextStatus })
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to update employee status.");
      }

      await onRefresh();

      onNotice(
        nextStatus
          ? "Employee activated successfully."
          : "Employee deactivated successfully."
      );
    } catch (err) {
      onError(err.message);
    }
  }

  return (
    <section className="employee-page">
      <div className="employee-page-heading">
        <div>
          <div className="eyebrow">WORKFORCE / EMPLOYEE DIRECTORY</div>
          <h2>Employee Management</h2>
          <p>Manage your team members, pod assignments and availability.</p>
        </div>

        <button className="primary" onClick={openAddForm}>
          + Add Employee
        </button>
      </div>

      <div className="employee-stats">
        <div className="employee-stat-card">
          <span>Total employees</span>
          <strong>{employees.length}</strong>
        </div>

        <div className="employee-stat-card">
          <span>Active employees</span>
          <strong>{activeCount}</strong>
        </div>

        <div className="employee-stat-card">
          <span>Inactive employees</span>
          <strong>{inactiveCount}</strong>
        </div>

        <div className="employee-stat-card">
          <span>Operational pods</span>
          <strong>{pods.length}</strong>
        </div>
      </div>

      <div className="panel employee-directory">
        <div className="employee-directory-heading">
          <div>
            <h3>Employee directory</h3>
            <p>Search and manage all registered employees.</p>
          </div>

          <span className="employee-count">
            {filteredEmployees.length} records
          </span>
        </div>

        <div className="employee-toolbar">
          <input
            type="search"
            placeholder="Search name, email or employee ID..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          <select
            value={podFilter}
            onChange={(event) => setPodFilter(event.target.value)}
          >
            <option value="All">All pods</option>
            {pods.map((pod) => (
              <option key={pod.id} value={pod.id}>
                {pod.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="All">All statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <div className="employee-table-wrap">
          <table className="employee-table">
            <thead>
              <tr>
                <th>EMPLOYEE</th>
                <th>EMPLOYEE ID</th>
                <th>EMAIL ADDRESS</th>
                <th>OPERATIONAL POD</th>
                <th>WEEKLY OFF</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>

            <tbody>
              {filteredEmployees.map((employee) => {
                const pod = pods.find(
                  (item) => item.id === employee.podId
                );

                const active = employee.active !== false;

                return (
                  <tr key={employee.id}>
                    <td>
                      <div className="employee-name-cell">
                        <div className="employee-avatar">
                          {employee.name.charAt(0).toUpperCase()}
                        </div>
                        <b>{employee.name}</b>
                      </div>
                    </td>

                    <td>{employee.id}</td>
                    <td>{employee.email}</td>
                    <td>{pod?.name || "Unassigned"}</td>
                    <td>{employee.weeklyOff}</td>

                    <td>
                      <span
                        className={`employee-status ${
                          active ? "active" : "inactive"
                        }`}
                      >
                        {active ? "Active" : "Inactive"}
                      </span>
                    </td>

                    <td>
                      <div className="employee-actions">
                        <button
                          className="action-button edit"
                          onClick={() => openEditForm(employee)}
                        >
                          Edit
                        </button>

                        <button
                          className={`action-button ${
                            active ? "deactivate" : "activate"
                          }`}
                          onClick={() => toggleStatus(employee)}
                        >
                          {active ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredEmployees.length === 0 && (
                <tr>
                  <td colSpan="7" className="employee-empty">
                    No employees found. Try changing your search or filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {showForm && (
        <div className="modal-backdrop">
          <div className="employee-modal">
            <div className="modal-heading">
              <div>
                <h3>{editingId ? "Edit employee" : "Add new employee"}</h3>
                <p>
                  {editingId
                    ? "Update employee information."
                    : "Enter the employee details below."}
                </p>
              </div>

              <button
                className="modal-close"
                onClick={() => setShowForm(false)}
                type="button"
              >
                ×
              </button>
            </div>

            <form onSubmit={saveEmployee}>
              <label>
                Employee name
                <input
                  type="text"
                  value={form.name}
                  onChange={(event) =>
                    updateField("name", event.target.value)
                  }
                  placeholder="Enter full name"
                  required
                />
              </label>

              <label>
                Email address
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) =>
                    updateField("email", event.target.value)
                  }
                  placeholder="employee@example.com"
                  required
                />
              </label>

              <div className="form-two-columns">
                <label>
                  Operational pod
                  <select
                    value={form.podId}
                    onChange={(event) =>
                      updateField("podId", event.target.value)
                    }
                    required
                  >
                    {pods.map((pod) => (
                      <option key={pod.id} value={pod.id}>
                        {pod.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Weekly off
                  <select
                    value={form.weeklyOff}
                    onChange={(event) =>
                      updateField("weeklyOff", event.target.value)
                    }
                    required
                  >
                    {[
                      "Monday",
                      "Tuesday",
                      "Wednesday",
                      "Thursday",
                      "Friday",
                      "Saturday",
                      "Sunday"
                    ].map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setShowForm(false)}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : editingId
                      ? "Save changes"
                      : "Add employee"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}


// ======================================================
// BRAND & PROCESS MANAGEMENT
// ======================================================

function BrandManagement({ employees, pods, brands, data, onRefresh, onError, onNotice }) {
  const [search, setSearch] = useState("");
  const [podFilter, setPodFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const processNames = data.processes || ["Customer Support", "Abandoned Cart", "Retention", "NDR"];
  const blankForm = { name: "", podId: pods[0]?.id || "P1", active: true, processes: processNames.map((name) => ({ name, enabled: false, minStaff: 1, operation: "NO_PUBLIC_HOLIDAYS", employeeIds: [] })) };
  const [form, setForm] = useState(blankForm);

  const rows = useMemo(() => brands.filter((brand) => {
    const matchesSearch = brand.name.toLowerCase().includes(search.toLowerCase()) || brand.id.toLowerCase().includes(search.toLowerCase());
    const matchesPod = podFilter === "All" || brand.podId === podFilter;
    const matchesStatus = statusFilter === "All" || (statusFilter === "Active" && brand.active !== false) || (statusFilter === "Inactive" && brand.active === false);
    return matchesSearch && matchesPod && matchesStatus;
  }), [brands, search, podFilter, statusFilter]);

  function getBrandProcesses(brandId) {
    return processNames.map((name) => {
      const rule = data.rules.find((item) => item.brandId === brandId && item.process === name);
      const employeeIds = data.assignments.filter((item) => item.brandId === brandId && item.process === name).map((item) => item.employeeId);
      return { name, enabled: Boolean(rule), minStaff: rule?.minStaff || 1, operation: rule?.operation || "NO_PUBLIC_HOLIDAYS", employeeIds };
    });
  }

  function openAdd() {
    setEditingId(null);
    setForm({ ...blankForm, podId: pods[0]?.id || "P1", processes: processNames.map((name) => ({ name, enabled: false, minStaff: 1, operation: "NO_PUBLIC_HOLIDAYS", employeeIds: [] })) });
    setShowForm(true); onError("");
  }

  function openEdit(brand) {
    setEditingId(brand.id);
    setForm({ name: brand.name, podId: brand.podId, active: brand.active !== false, processes: getBrandProcesses(brand.id) });
    setShowForm(true); onError("");
  }

  function updateProcess(index, field, value) {
    setForm((previous) => ({ ...previous, processes: previous.processes.map((item, i) => i === index ? { ...item, [field]: value } : item) }));
  }

  async function saveBrand(event) {
    event.preventDefault(); setSaving(true); onError(""); onNotice("");
    try {
      const payload = { ...form, processes: form.processes.filter((item) => item.enabled).map(({ enabled, ...item }) => item) };
      const response = await fetch(editingId ? `${API}/brands/${editingId}` : `${API}/brands`, {
        method: editingId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save brand.");
      await onRefresh(); setShowForm(false); onNotice(editingId ? "Brand updated successfully." : "Brand created successfully.");
    } catch (err) { onError(err.message); } finally { setSaving(false); }
  }

  async function toggleBrand(brand) {
    const active = brand.active === false;
    if (!window.confirm(`${active ? "Activate" : "Deactivate"} ${brand.name}?`)) return;
    try {
      const response = await fetch(`${API}/brands/${brand.id}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Unable to update brand.");
      await onRefresh(); onNotice(active ? "Brand activated." : "Brand deactivated."); onError("");
    } catch (err) { onError(err.message); }
  }

  const activeBrands = brands.filter((brand) => brand.active !== false).length;
  const configuredProcesses = data.rules.length;
  const totalAssignments = data.assignments.length;

  return (
    <section className="employee-page">
      <div className="employee-page-heading">
        <div><div className="eyebrow">OPERATIONS / BRAND CONFIGURATION</div><h2>Brand &amp; Process Management</h2><p>Manage client brands, operational pods, processes and staffing coverage.</p></div>
        <button className="primary" onClick={openAdd}>+ Add Brand</button>
      </div>
      <div className="employee-stats">
        <div className="employee-stat-card"><span>Total brands</span><strong>{brands.length}</strong></div>
        <div className="employee-stat-card"><span>Active brands</span><strong>{activeBrands}</strong></div>
        <div className="employee-stat-card"><span>Configured processes</span><strong>{configuredProcesses}</strong></div>
        <div className="employee-stat-card"><span>Employee assignments</span><strong>{totalAssignments}</strong></div>
      </div>
      <div className="panel employee-directory">
        <div className="employee-directory-heading"><div><h3>Brand directory</h3><p>Search brands and review their pod, processes and assigned team.</p></div><span className="employee-count">{rows.length} records</span></div>
        <div className="employee-toolbar">
          <input type="search" placeholder="Search brand name or ID..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <select value={podFilter} onChange={(e) => setPodFilter(e.target.value)}><option value="All">All pods</option>{pods.map((pod) => <option key={pod.id} value={pod.id}>{pod.name}</option>)}</select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="All">All statuses</option><option value="Active">Active</option><option value="Inactive">Inactive</option></select>
        </div>
        <div className="employee-table-wrap">
          <table className="employee-table"><thead><tr><th>BRAND</th><th>BRAND ID</th><th>OPERATIONAL POD</th><th>PROCESSES</th><th>ASSIGNED STAFF</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>
            {rows.map((brand) => {
              const pod = pods.find((item) => item.id === brand.podId);
              const configured = getBrandProcesses(brand.id).filter((item) => item.enabled);
              const staffIds = [...new Set(data.assignments.filter((item) => item.brandId === brand.id).map((item) => item.employeeId))];
              return <tr key={brand.id}><td><b>{brand.name}</b></td><td>{brand.id}</td><td>{pod?.name || "Unassigned"}</td><td><div className="brand-process-chips">{configured.length ? configured.map((item) => <span key={item.name}>{item.name}</span>) : <small>Not configured</small>}</div></td><td>{staffIds.length} employees</td><td><span className={`employee-status ${brand.active === false ? "inactive" : "active"}`}>{brand.active === false ? "Inactive" : "Active"}</span></td><td><div className="employee-actions"><button className="action-button edit" onClick={() => openEdit(brand)}>Edit</button><button className={`action-button ${brand.active === false ? "activate" : "deactivate"}`} onClick={() => toggleBrand(brand)}>{brand.active === false ? "Activate" : "Deactivate"}</button></div></td></tr>;
            })}
            {rows.length === 0 && <tr><td colSpan="7" className="employee-empty">No brands match your search.</td></tr>}
          </tbody></table>
        </div>
      </div>

      {showForm && <div className="modal-backdrop"><div className="employee-modal brand-modal"><div className="modal-heading"><div><h3>{editingId ? "Edit brand" : "Add new brand"}</h3><p>Configure the brand, its operating processes and assigned employees.</p></div><button className="modal-close" type="button" onClick={() => setShowForm(false)}>×</button></div>
        <form onSubmit={saveBrand}>
          <div className="form-two-columns"><label>Brand name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Enter brand/client name" required /></label><label>Operational pod<select value={form.podId} onChange={(e) => setForm({ ...form, podId: e.target.value })}>{pods.map((pod) => <option key={pod.id} value={pod.id}>{pod.name}</option>)}</select></label></div>
          <div className="brand-process-config"><h4>Process &amp; staffing configuration</h4><p>Select the processes this brand operates and assign eligible employees.</p>
            {form.processes.map((proc, index) => <div className="brand-process-row" key={proc.name}><label className="process-toggle"><input type="checkbox" checked={proc.enabled} onChange={(e) => updateProcess(index, "enabled", e.target.checked)} /><span>{proc.name}</span></label>
              {proc.enabled && <div className="process-fields"><label>Minimum staff<input type="number" min="1" max="30" value={proc.minStaff} onChange={(e) => updateProcess(index, "minStaff", Number(e.target.value))} required /></label><label>Operating calendar<select value={proc.operation} onChange={(e) => updateProcess(index, "operation", e.target.value)}><option value="ALL_DAYS">All days</option><option value="NO_PUBLIC_HOLIDAYS">Exclude public holidays</option><option value="NO_SUNDAYS_OR_HOLIDAYS">Exclude Sundays &amp; holidays</option></select></label><label className="process-employees">Assigned employees<select multiple value={proc.employeeIds} onChange={(e) => updateProcess(index, "employeeIds", Array.from(e.target.selectedOptions, (option) => option.value))}>{employees.filter((employee) => employee.active !== false).map((employee) => <option key={employee.id} value={employee.id}>{employee.name} · {pods.find((pod) => pod.id === employee.podId)?.name || "No pod"}</option>)}</select><small>Hold Ctrl (Windows) or Cmd (Mac) to select multiple employees.</small></label></div>}
            </div>)}
          </div>
          <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)} disabled={saving}>Cancel</button><button type="submit" className="primary" disabled={saving}>{saving ? "Saving..." : editingId ? "Save changes" : "Create brand"}</button></div>
        </form>
      </div></div>}
    </section>
  );
}



// ======================================================
// EMPLOYEE-TO-BRAND ASSIGNMENT MANAGEMENT
// ======================================================
function AssignmentManagement({ employees, brands, pods, data, onRefresh, onError, onNotice }) {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState("All");
  const [employeeFilter, setEmployeeFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ employeeId: "", brandId: "", process: "" });
  const processNames = data.processes || [];
  const configuredBrands = brands.filter((brand) => brand.active !== false);
  const activeEmployees = employees.filter((employee) => employee.active !== false);
  const availableProcesses = useMemo(() => {
    if (!form.brandId) return [];
    return data.rules.filter((rule) => rule.brandId === form.brandId).map((rule) => rule.process);
  }, [form.brandId, data.rules]);

  async function loadAssignments() {
    const response = await fetch(`${API}/assignments`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to load assignments.");
    setRows(result);
  }
  useEffect(() => { loadAssignments().catch((err) => onError(err.message)); }, []);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      const employee = row.employee || employees.find((item) => item.id === row.employeeId);
      const brand = row.brand || brands.find((item) => item.id === row.brandId);
      const matchesSearch = [employee?.name, employee?.email, row.employeeId, brand?.name, row.process].some((value) => String(value || "").toLowerCase().includes(term));
      return matchesSearch && (brandFilter === "All" || row.brandId === brandFilter) && (employeeFilter === "All" || row.employeeId === employeeFilter);
    });
  }, [rows, search, brandFilter, employeeFilter, employees, brands]);

  function openAdd() {
    const brand = configuredBrands.find((item) => data.rules.some((rule) => rule.brandId === item.id));
    const process = brand ? data.rules.find((rule) => rule.brandId === brand.id)?.process : "";
    setEditingId(null);
    setForm({ employeeId: activeEmployees[0]?.id || "", brandId: brand?.id || "", process: process || "" });
    setShowForm(true); onError("");
  }
  function openEdit(row) {
    setEditingId(row.id);
    setForm({ employeeId: row.employeeId, brandId: row.brandId, process: row.process });
    setShowForm(true); onError("");
  }
  async function save(event) {
    event.preventDefault(); setSaving(true); onError(""); onNotice("");
    try {
      const response = await fetch(editingId ? `${API}/assignments/${editingId}` : `${API}/assignments`, {
        method: editingId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save assignment.");
      await Promise.all([loadAssignments(), onRefresh()]);
      setShowForm(false); onNotice(editingId ? "Assignment updated successfully." : "Employee assigned successfully.");
    } catch (err) { onError(err.message); } finally { setSaving(false); }
  }
  async function remove(row) {
    if (!window.confirm("Remove this employee assignment?")) return;
    try {
      const response = await fetch(`${API}/assignments/${row.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to remove assignment.");
      await Promise.all([loadAssignments(), onRefresh()]); onNotice("Assignment removed successfully."); onError("");
    } catch (err) { onError(err.message); }
  }

  const brandCount = new Set(rows.map((row) => row.brandId)).size;
  const assignedEmployees = new Set(rows.map((row) => row.employeeId)).size;
  return <section className="employee-page">
    <div className="employee-page-heading"><div><div className="eyebrow">WORKFORCE / ASSIGNMENT CONFIGURATION</div><h2>Employee-to-Brand Assignments</h2><p>Assign active employees to configured brand processes and manage team coverage.</p></div><button className="primary" onClick={openAdd}>+ Add Assignment</button></div>
    <div className="employee-stats">
      <div className="employee-stat-card"><span>Total assignments</span><strong>{rows.length}</strong></div>
      <div className="employee-stat-card"><span>Assigned employees</span><strong>{assignedEmployees}</strong></div>
      <div className="employee-stat-card"><span>Brands with staff</span><strong>{brandCount}</strong></div>
      <div className="employee-stat-card"><span>Available employees</span><strong>{activeEmployees.length}</strong></div>
    </div>
    <div className="panel employee-directory">
      <div className="employee-directory-heading"><div><h3>Assignment directory</h3><p>Review, edit or remove employee-to-brand process assignments.</p></div><span className="employee-count">{filtered.length} records</span></div>
      <div className="employee-toolbar"><input type="search" placeholder="Search employee, brand or process..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}><option value="All">All brands</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select>
        <select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)}><option value="All">All employees</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select>
      </div>
      <div className="employee-table-wrap"><table className="employee-table"><thead><tr><th>EMPLOYEE</th><th>EMPLOYEE ID</th><th>BRAND</th><th>OPERATIONAL POD</th><th>PROCESS</th><th>ACTIONS</th></tr></thead><tbody>
        {filtered.map((row) => { const employee = row.employee || employees.find((item) => item.id === row.employeeId); const brand = row.brand || brands.find((item) => item.id === row.brandId); const pod = pods.find((item) => item.id === employee?.podId); return <tr key={row.id}><td><b>{employee?.name || "Unknown employee"}</b></td><td>{row.employeeId}</td><td>{brand?.name || "Unknown brand"}</td><td>{pod?.name || "Unassigned"}</td><td><span className="brand-process-chips"><span>{row.process}</span></span></td><td><div className="employee-actions"><button className="action-button edit" onClick={() => openEdit(row)}>Edit</button><button className="action-button deactivate" onClick={() => remove(row)}>Remove</button></div></td></tr>; })}
        {!filtered.length && <tr><td colSpan="6" className="employee-empty">No assignments found. Add an assignment or adjust your filters.</td></tr>}
      </tbody></table></div>
    </div>
    {showForm && <div className="modal-backdrop"><div className="employee-modal"><div className="modal-heading"><div><h3>{editingId ? "Edit assignment" : "Create assignment"}</h3><p>Select an employee, a brand and a process configured for that brand.</p></div><button className="modal-close" type="button" onClick={() => setShowForm(false)}>×</button></div>
      <form onSubmit={save}><label>Employee<select required value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}><option value="">Select employee</option>{activeEmployees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name} · {employee.id}</option>)}</select></label>
        <label>Brand<select required value={form.brandId} onChange={(e) => { const brandId = e.target.value; const firstProcess = data.rules.find((rule) => rule.brandId === brandId)?.process || ""; setForm({ ...form, brandId, process: firstProcess }); }}><option value="">Select brand</option>{configuredBrands.filter((brand) => data.rules.some((rule) => rule.brandId === brand.id)).map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>
        <label>Process<select required value={form.process} onChange={(e) => setForm({ ...form, process: e.target.value })}><option value="">Select process</option>{availableProcesses.map((process) => <option key={process} value={process}>{process}</option>)}</select></label>
        {!availableProcesses.length && <p className="muted">No process is configured for this brand. Configure a process in Brand Management first.</p>}
        <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)} disabled={saving}>Cancel</button><button type="submit" className="primary" disabled={saving || !form.employeeId || !form.brandId || !form.process}>{saving ? "Saving..." : editingId ? "Save changes" : "Create assignment"}</button></div>
      </form>
    </div></div>}
  </section>;
}

// ======================================================
// ROSTER DASHBOARD
// ======================================================

function RosterDashboard({
  month,
  setMonth,
  generate,
  loading,
  view,
  setView,
  filter,
  setFilter,
  employees,
  pods,
  brands,
  data,
  roster,
  days,
  visibleEmployees,
  stats,
  changeStatus
}) {
  return (
    <>
      <section className="welcome-row">
        <div>
          <h2>Monthly overview</h2>
          <p>Plan team coverage, review conflicts and keep every process running.</p>
        </div>

        <div className="generate-controls">
          <input
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
          />

          <button
            className="primary"
            onClick={generate}
            disabled={loading}
          >
            {loading ? "Generating…" : "✦ Generate roster"}
          </button>
        </div>
      </section>

      <section className="stats-grid">
        <Stat
          label="TEAM MEMBERS"
          value={stats.employees}
          note="Active employees"
          icon="♙"
        />

        <Stat
          label="BRANDS"
          value={stats.brands}
          note="Across 5 operational pods"
          icon="◇"
        />

        <Stat
          label="WORK ASSIGNMENTS"
          value={stats.workCount.toLocaleString("en-IN")}
          note="Scheduled this month"
          icon="▦"
        />

        <Stat
          label="VALIDATION ISSUES"
          value={stats.issueCount}
          note={
            stats.issueCount
              ? "Needs attention"
              : "No unresolved issues"
          }
          icon="!"
          warn={stats.issueCount > 0}
        />
      </section>

      <section className="content-grid">
        <div className="panel roster-panel">
          <div className="panel-heading">
            <div>
              <h3>Roster calendar</h3>
              <p>
                {roster
                  ? `Generated for ${roster.month}`
                  : "Generate a roster to view employee schedules"}
              </p>
            </div>

            <div className="legend">
              <span><i className="work" />Work</span>
              <span><i className="off" />Off</span>
              <span><i className="leave" />Leave</span>
            </div>
          </div>

          <div className="filters">
            <div className="tabs">
              {["Company", "Pod", "Brand", "Employee"].map((item) => (
                <button
                  className={view === item ? "selected" : ""}
                  onClick={() => {
                    setView(item);
                    setFilter("All");
                  }}
                  key={item}
                >
                  {item}
                </button>
              ))}
            </div>

            {view !== "Company" && (
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="All">All {view.toLowerCase()}s</option>

                {view === "Pod" &&
                  pods.map((pod) => (
                    <option value={pod.id} key={pod.id}>
                      {pod.name}
                    </option>
                  ))}

                {view === "Brand" &&
                  brands.map((brand) => (
                    <option value={brand.id} key={brand.id}>
                      {brand.name}
                    </option>
                  ))}

                {view === "Employee" &&
                  employees.map((employee) => (
                    <option value={employee.id} key={employee.id}>
                      {employee.name}
                    </option>
                  ))}
              </select>
            )}
          </div>

          {!roster ? (
            <div className="empty-state">
              <div>▦</div>
              <h3>Your roster is ready to generate</h3>
              <p>Select a month and generate the first team roster.</p>
              <button className="primary" onClick={generate}>
                Generate monthly roster
              </button>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="roster-table">
                <thead>
                  <tr>
                    <th className="sticky-col">EMPLOYEE</th>
                    {days.map((day) => (
                      <th key={day.date}>
                        <b>{new Date(`${day.date}T12:00:00`).getDate()}</b>
                        <small>{day.day.slice(0, 3)}</small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleEmployees.map((employee) => (
                    <tr key={employee.id}>
                      <td className="sticky-col employee-cell">
                        <b>{employee.name}</b>
                        <small>
                          {pods.find((pod) => pod.id === employee.podId)?.name}
                        </small>
                      </td>

                      {days.map((day) => {
                        const cell = day.assignments.find(
                          (item) => item.employeeId === employee.id
                        );

                        return (
                          <td key={day.date}>
                            <select
                              aria-label={`${employee.name} ${day.date}`}
                              className={`status status-${cell?.status?.toLowerCase()}`}
                              value={cell?.status || "OFF"}
                              onChange={(event) =>
                                changeStatus(
                                  day.date,
                                  employee.id,
                                  event.target.value
                                )
                              }
                            >
                              <option value="WORK">W</option>
                              <option value="OFF">O</option>
                              <option value="LEAVE">L</option>
                              <option value="HOLIDAY">H</option>
                            </select>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="table-foot">
            Showing {visibleEmployees.length} of {employees.length} employees
            · Select a status cell to make a manual change.
          </div>
        </div>

        <div className="right-column">
          <div className="panel validation-panel">
            <div className="panel-heading">
              <div>
                <h3>Roster validation</h3>
                <p>Coverage and scheduling checks</p>
              </div>

              <span
                className={`validation-badge ${
                  roster?.validation?.valid ? "good" : "bad"
                }`}
              >
                {roster?.validation?.valid ? "Valid" : "Review"}
              </span>
            </div>

            {!roster ? (
              <p className="muted">Generate a roster to run validation.</p>
            ) : roster.validation.issues.length === 0 ? (
              <div className="success-state">
                <span>✓</span>
                <b>All checks passed</b>
                <p>No coverage gaps or scheduling conflicts found.</p>
              </div>
            ) : (
              <div className="issue-list">
                {roster.validation.issues.slice(0, 12).map((issue, index) => (
                  <div className="issue" key={index}>
                    <span>!</span>
                    <div>
                      <b>{issue.type.replaceAll("_", " ")}</b>
                      <p>{issue.message}</p>
                    </div>
                  </div>
                ))}

                {roster.validation.issues.length > 12 && (
                  <small>
                    And {roster.validation.issues.length - 12} more issues…
                  </small>
                )}
              </div>
            )}
          </div>

          <div className="panel team-panel">
            <div className="panel-heading">
              <div>
                <h3>Operational pods</h3>
                <p>Team structure and pod leads</p>
              </div>
            </div>

            {pods.map((pod) => (
              <div className="pod-row" key={pod.id}>
                <div className="pod-icon">{pod.name.slice(0, 1)}</div>

                <div>
                  <b>{pod.name}</b>
                  <small>Lead: {pod.lead}</small>
                </div>

                <strong>
                  {employees.filter((employee) => employee.podId === pod.id).length}
                  <small> members</small>
                </strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer>
        DATASTRAW · SMART ROSTER MANAGEMENT
        <span>Assessment MVP · React + Express</span>
      </footer>
    </>
  );
}

function Stat({ label, value, note, icon, warn }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${warn ? "warning" : ""}`}>
        {icon}
      </div>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        <p>{note}</p>
      </div>
    </div>
  );
}

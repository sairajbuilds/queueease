import { NavLink, Outlet } from 'react-router-dom';

export default function AdminLayout() {
  return (
    <>
      <h1>Admin</h1>
      <nav className="tabs" aria-label="Admin sections">
        <NavLink end to="/admin">Today</NavLink>
        <NavLink to="/admin/departments">Departments</NavLink>
        <NavLink to="/admin/services">Services</NavLink>
        <NavLink to="/admin/counters">Counters</NavLink>
        <NavLink to="/admin/staff">Staff</NavLink>
        <NavLink to="/admin/reports">Reports</NavLink>
        <NavLink to="/admin/notifications">Notifications</NavLink>
      </nav>
      <Outlet />
    </>
  );
}

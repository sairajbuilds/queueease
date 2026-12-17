import { Link, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import RequireRole from './components/RequireRole.jsx';
import Home from './pages/Home.jsx';
import Book from './pages/Book.jsx';
import Track from './pages/Track.jsx';
import Board, { BoardIndex } from './pages/Board.jsx';
import Login from './pages/Login.jsx';
import StaffDashboard from './pages/staff/StaffDashboard.jsx';
import AdminLayout from './pages/admin/AdminLayout.jsx';
import Overview from './pages/admin/Overview.jsx';
import Departments from './pages/admin/Departments.jsx';
import Services from './pages/admin/Services.jsx';
import Counters from './pages/admin/Counters.jsx';
import Staff from './pages/admin/Staff.jsx';
import Notifications from './pages/admin/Notifications.jsx';
import Reports from './pages/admin/Reports.jsx';

function NotFound() {
  return (
    <>
      <h1>Page not found</h1>
      <p><Link to="/">Go to the home page</Link></p>
    </>
  );
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/book" element={<Book />} />
        <Route path="/track/:accessCode" element={<Track />} />
        <Route path="/board" element={<BoardIndex />} />
        <Route path="/board/:officeId" element={<Board />} />
        <Route path="/login" element={<Login />} />
        <Route path="/staff" element={<RequireRole roles={['staff']}><StaffDashboard /></RequireRole>} />
        <Route path="/admin" element={<RequireRole roles={['admin']}><AdminLayout /></RequireRole>}>
          <Route index element={<Overview />} />
          <Route path="departments" element={<Departments />} />
          <Route path="services" element={<Services />} />
          <Route path="counters" element={<Counters />} />
          <Route path="staff" element={<Staff />} />
          <Route path="reports" element={<Reports />} />
          <Route path="notifications" element={<Notifications />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}

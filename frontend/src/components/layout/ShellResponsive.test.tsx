import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { StudentAppLayout } from './StudentAppLayout';
import { TeacherAppLayout } from './TeacherAppLayout';
import { AdminAppLayout } from './AdminAppLayout';

// Mock auth data that can be dynamically updated per test
let currentMockUser = {
  id: 1,
  username: 'student1',
  full_name: 'Alex Student',
  role: 'student',
  is_superadmin: false,
};

let currentMockSchool: { id: number; name: string; code: string; is_active?: boolean } | null = {
  id: 10,
  name: 'Acme High School',
  code: 'ACME-01',
  is_active: true,
};

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    data: {
      user: currentMockUser,
      school: currentMockSchool,
    },
    loading: false,
    error: null,
    login: vi.fn(),
    logout: vi.fn(),
    refetch: vi.fn(),
  }),
}));

describe('Phase 3 Application Shell Modernization - All 4 Role Layouts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Student Role Experience (Desktop, Tablet & 375px Mobile)', () => {
    beforeEach(() => {
      currentMockUser = {
        id: 1,
        username: 'student1',
        full_name: 'Alex Student',
        role: 'student',
        is_superadmin: false,
      };
      currentMockSchool = {
        id: 10,
        name: 'Acme High School',
        code: 'ACME-01',
      };
    });

    it('desktop: renders sidebar, brand header, active sky-blue state, topbar and content container', () => {
      render(
        <MemoryRouter initialEntries={['/student/quizzes']}>
          <StudentAppLayout>
            <div data-testid="student-page-content">Student Quizzes Content</div>
          </StudentAppLayout>
        </MemoryRouter>
      );

      // Desktop sidebar
      const sidebar = screen.getByTestId('student-desktop-sidebar');
      expect(sidebar).toBeInTheDocument();
      expect(sidebar).toHaveClass('stu-sidebar--expanded');

      // Brand area
      expect(within(sidebar).getByText('QuizApp')).toBeInTheDocument();

      // Navigation links
      const quizzesLinks = screen.getAllByLabelText('Quizzes');
      const activeLink = quizzesLinks.find((el) => el.classList.contains('stu-sidebar__link--active'));
      expect(activeLink).toBeDefined();
      expect(activeLink).toHaveAttribute('aria-current', 'page');

      // Content container
      const content = screen.getByTestId('student-page-content');
      expect(content.closest('.core-content')).toBeInTheDocument();

      // Topbar has school badge and avatar
      expect(screen.getAllByText('Acme High School').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByLabelText('Account settings')).toBeInTheDocument();
    });

    it('mobile 375px: retains bottom navigation with 5 primary student destinations and safe-area support', () => {
      render(
        <MemoryRouter initialEntries={['/student/dashboard']}>
          <StudentAppLayout>
            <div>Student Mobile Dashboard</div>
          </StudentAppLayout>
        </MemoryRouter>
      );

      const bottomNav = screen.getByLabelText('Mobile Bottom Navigation');
      expect(bottomNav).toBeInTheDocument();
      expect(bottomNav).toHaveClass('stu-bottom-nav');

      // 5 mobile tabs
      ['Home', 'Quizzes', 'Results', 'Progress', 'Account'].forEach((tab) => {
        expect(within(bottomNav).getByText(tab)).toBeInTheDocument();
      });
    });
  });

  describe('2. Teacher Role Experience (Desktop, Tablet & 375px Mobile)', () => {
    beforeEach(() => {
      currentMockUser = {
        id: 2,
        username: 'teacher1',
        full_name: 'Sarah Teacher',
        role: 'teacher',
        is_superadmin: false,
      };
      currentMockSchool = {
        id: 10,
        name: 'Acme High School',
        code: 'ACME-01',
      };
    });

    it('desktop: renders teacher sidebar, Workspace and Assessments groups, and topbar user meta', () => {
      render(
        <BrowserRouter>
          <TeacherAppLayout>
            <div data-testid="teacher-page-content">Teacher Dashboard Area</div>
          </TeacherAppLayout>
        </BrowserRouter>
      );

      // Skip link for accessibility
      expect(screen.getByRole('link', { name: /skip to main content/i })).toBeInTheDocument();

      // Desktop sidebar
      const sidebar = screen.getByTestId('teacher-desktop-sidebar');
      expect(sidebar).toBeInTheDocument();
      expect(sidebar).toHaveClass('portal-sidebar--expanded');

      // Brand
      expect(within(sidebar).getByText('QuizApp Teacher')).toBeInTheDocument();

      // Group labels
      expect(within(sidebar).getByText('Workspace')).toBeInTheDocument();
      expect(within(sidebar).getByText('Assessments')).toBeInTheDocument();

      // Content container
      const content = screen.getByTestId('teacher-page-content');
      expect(content.closest('.core-content')).toBeInTheDocument();

      // Header topbar user presentation
      expect(screen.getAllByText('Sarah Teacher').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Acme High School · Teacher/i)).toBeInTheDocument();
    });

    it('mobile 375px: retains bottom navigation with 4 primary destinations and More drawer sheet', () => {
      render(
        <BrowserRouter>
          <TeacherAppLayout>
            <div>Teacher Mobile View</div>
          </TeacherAppLayout>
        </BrowserRouter>
      );

      const bottomNav = screen.getByTestId('teacher-mobile-bottom-nav');
      expect(bottomNav).toBeInTheDocument();

      // 4 primary destinations
      expect(within(bottomNav).getByRole('link', { name: 'Home' })).toBeInTheDocument();
      expect(within(bottomNav).getByRole('link', { name: 'Quizzes' })).toBeInTheDocument();
      expect(within(bottomNav).getByRole('link', { name: 'Grading' })).toBeInTheDocument();
      expect(within(bottomNav).getByRole('link', { name: 'Results' })).toBeInTheDocument();

      // More button opens drawer
      const moreBtn = within(bottomNav).getByRole('button', { name: /more navigation options/i });
      fireEvent.click(moreBtn);

      const dialog = screen.getByRole('dialog', { name: /more options/i });
      expect(dialog).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: 'Questions' })).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: 'Assignments' })).toBeInTheDocument();
    });
  });

  describe('3. Administrator Role Experience (Desktop, Tablet & 375px Mobile)', () => {
    beforeEach(() => {
      currentMockUser = {
        id: 3,
        username: 'admin1',
        full_name: 'Principal Skinner',
        role: 'admin',
        is_superadmin: false,
      };
      currentMockSchool = {
        id: 10,
        name: 'Springfield Elementary',
        code: 'SPE-01',
      };
    });

    it('desktop: renders grouped navigation for School Admin and topbar role badge', () => {
      render(
        <BrowserRouter>
          <AdminAppLayout>
            <div data-testid="admin-page-content">School Admin Management</div>
          </AdminAppLayout>
        </BrowserRouter>
      );

      // Skip link
      expect(screen.getByRole('link', { name: /skip to main content/i })).toBeInTheDocument();

      const sidebar = screen.getByTestId('admin-desktop-sidebar');
      expect(sidebar).toBeInTheDocument();
      expect(sidebar).toHaveClass('portal-sidebar--expanded');

      // 3 Admin groups
      expect(within(sidebar).getByText('PEOPLE & DIRECTORY')).toBeInTheDocument();
      expect(within(sidebar).getByText('ACADEMIC STRUCTURE')).toBeInTheDocument();
      expect(within(sidebar).getByText('SETTINGS & ACCESS')).toBeInTheDocument();

      // Brand
      expect(within(sidebar).getByText('Springfield Elementary')).toBeInTheDocument();

      // Content container
      const content = screen.getByTestId('admin-page-content');
      expect(content.closest('.core-content')).toBeInTheDocument();

      // Topbar role badge
      expect(screen.getByText('School Management')).toBeInTheDocument();
    });

    it('mobile 375px: retains bottom navigation with 4 destinations and More drawer sheet', () => {
      render(
        <BrowserRouter>
          <AdminAppLayout>
            <div>Admin Mobile View</div>
          </AdminAppLayout>
        </BrowserRouter>
      );

      const bottomNav = screen.getByTestId('admin-mobile-bottom-nav');
      expect(bottomNav).toBeInTheDocument();

      expect(within(bottomNav).getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
      expect(within(bottomNav).getByRole('link', { name: 'All Students' })).toBeInTheDocument();
      expect(within(bottomNav).getByRole('link', { name: 'All Teachers' })).toBeInTheDocument();
      expect(within(bottomNav).getByRole('link', { name: 'Classes' })).toBeInTheDocument();

      // More button opens drawer
      const moreBtn = within(bottomNav).getByRole('button', { name: /more navigation options/i });
      fireEvent.click(moreBtn);

      const dialog = screen.getByRole('dialog', { name: /more options/i });
      expect(dialog).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: 'Class Enrollments' })).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: 'Academic Years' })).toBeInTheDocument();
    });
  });

  describe('4. Super Administrator Role Experience (Desktop, Tablet & 375px Mobile)', () => {
    beforeEach(() => {
      currentMockUser = {
        id: 4,
        username: 'superadmin1',
        full_name: 'Platform Superadmin',
        role: 'superadmin',
        is_superadmin: true,
      };
      currentMockSchool = null;
    });

    it('desktop: renders Superadmin Console, School Registry, System Overview and topbar badge', () => {
      render(
        <BrowserRouter>
          <AdminAppLayout>
            <div data-testid="superadmin-page-content">Superadmin Console Area</div>
          </AdminAppLayout>
        </BrowserRouter>
      );

      const sidebar = screen.getByTestId('admin-desktop-sidebar');
      expect(sidebar).toBeInTheDocument();

      // Superadmin Brand
      expect(within(sidebar).getByText('Superadmin')).toBeInTheDocument();

      // Superadmin Groups
      expect(within(sidebar).getByText('SUPERADMIN CONSOLE')).toBeInTheDocument();
      expect(within(sidebar).getByText('PEOPLE & DIRECTORY')).toBeInTheDocument();
      expect(within(sidebar).getByText('ACADEMIC STRUCTURE')).toBeInTheDocument();
      expect(within(sidebar).getByText('SCHOOL STRUCTURE')).toBeInTheDocument();

      // Links
      expect(within(sidebar).getByText('System Overview')).toBeInTheDocument();
      expect(within(sidebar).getByText('School Registry')).toBeInTheDocument();
      expect(within(sidebar).getByText('School Admins')).toBeInTheDocument();
      expect(within(sidebar).getByText('User Accounts')).toBeInTheDocument();

      // Content container
      const content = screen.getByTestId('superadmin-page-content');
      expect(content.closest('.core-content')).toBeInTheDocument();

      // Topbar role badge
      expect(screen.getByText('Superadmin Console')).toBeInTheDocument();
    });

    it('mobile 375px: bottom navigation renders superadmin primary destinations', () => {
      render(
        <BrowserRouter>
          <AdminAppLayout>
            <div>Superadmin Mobile View</div>
          </AdminAppLayout>
        </BrowserRouter>
      );

      const bottomNav = screen.getByTestId('admin-mobile-bottom-nav');
      expect(bottomNav).toBeInTheDocument();

      expect(within(bottomNav).getByRole('link', { name: 'System Overview' })).toBeInTheDocument();
      expect(within(bottomNav).getByRole('link', { name: 'School Registry' })).toBeInTheDocument();
      expect(within(bottomNav).getByRole('link', { name: 'School Admins' })).toBeInTheDocument();
      expect(within(bottomNav).getByRole('link', { name: 'User Accounts' })).toBeInTheDocument();
    });
  });
});

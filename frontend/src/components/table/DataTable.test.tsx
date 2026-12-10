import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DataTable, type Column } from './DataTable';

interface StudentItem {
  id: number;
  name: string;
  grade: string;
  score: number;
}

const TEST_DATA: StudentItem[] = [
  { id: 1, name: 'Alice Smith', grade: 'Grade 10', score: 95 },
  { id: 2, name: 'Bob Jones', grade: 'Grade 10', score: 82 },
  { id: 3, name: 'Charlie Brown', grade: 'Grade 11', score: 74 },
  { id: 4, name: 'Diana Prince', grade: 'Grade 11', score: 88 },
];

const COLUMNS: Column<StudentItem>[] = [
  { id: 'name', header: 'Name', accessor: 'name', sortable: true },
  { id: 'grade', header: 'Grade', accessor: 'grade', sortable: true },
  { id: 'score', header: 'Score', accessor: 'score', sortable: true, align: 'right' },
];

describe('DataTable Primitive', () => {
  it('renders a table skeleton while loading', () => {
    const { container } = render(
      <DataTable
        columns={COLUMNS}
        data={[]}
        keyExtractor={(item) => item.id}
        loading
      />
    );

    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
    expect(container.querySelector('.data-table__loading-skeleton')).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
  });

  it('renders table headers and rows', () => {
    render(
      <DataTable
        columns={COLUMNS}
        data={TEST_DATA}
        keyExtractor={(item) => item.id}
      />
    );
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Grade')).toBeInTheDocument();
    expect(screen.getByText('Score')).toBeInTheDocument();
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
  });

  it('selects and deselects only the visible page while preserving selections on other pages', () => {
    const data = Array.from({ length: 11 }, (_, index) => ({
      id: index + 1,
      name: `Student ${index + 1}`,
    }));
    const columns: Column<(typeof data)[number]>[] = [
      { id: 'name', header: 'Name', accessor: 'name' },
    ];
    let selectedKeys: (string | number)[] = [11];
    const onChange = (keys: (string | number)[]) => {
      selectedKeys = keys;
    };

    const { rerender } = render(
      <DataTable
        columns={columns}
        data={data}
        keyExtractor={(item) => item.id}
        selection={{ selectedKeys, onChange }}
      />
    );

    const selectAllButton = screen.getByRole('button', { name: 'Select all 10 rows on this page' });
    expect(selectAllButton).toHaveTextContent('Select all');
    fireEvent.click(selectAllButton);
    expect(selectedKeys).toEqual([11, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    rerender(
      <DataTable
        columns={columns}
        data={data}
        keyExtractor={(item) => item.id}
        selection={{ selectedKeys, onChange }}
      />
    );
    const deselectAllButton = screen.getByRole('button', { name: 'Deselect all 10 rows on this page' });
    expect(deselectAllButton).toHaveTextContent('Deselect all');
    fireEvent.click(deselectAllButton);
    expect(selectedKeys).toEqual([11]);
  });

  it('keeps unselectable rows out of page-wide selection', () => {
    const onChange = vi.fn();
    render(
      <DataTable
        columns={COLUMNS}
        data={TEST_DATA}
        keyExtractor={(item) => item.id}
        selection={{
          selectedKeys: [2],
          onChange,
          isRowSelectable: (row) => row.id !== 1,
        }}
      />
    );

    expect(screen.getByRole('checkbox', { name: 'Select row 1' })).toBeDisabled();
    const selectAll = screen.getByRole('button', { name: 'Select all 3 rows on this page' });
    expect(selectAll).toHaveAttribute('aria-pressed', 'mixed');
    fireEvent.click(selectAll);
    expect(onChange).toHaveBeenCalledWith([2, 3, 4]);
  });

  it('filters rows based on search input', () => {
    render(
      <DataTable
        columns={COLUMNS}
        data={TEST_DATA}
        keyExtractor={(item) => item.id}
      />
    );
    const searchInput = screen.getByLabelText(/search records/i);
    fireEvent.change(searchInput, { target: { value: 'Diana' } });

    expect(screen.getByText('Diana Prince')).toBeInTheDocument();
    expect(screen.queryByText('Alice Smith')).not.toBeInTheDocument();
  });

  it('shows empty state when search matches nothing', () => {
    render(
      <DataTable
        columns={COLUMNS}
        data={TEST_DATA}
        keyExtractor={(item) => item.id}
        emptyTitle="No students found"
      />
    );
    const searchInput = screen.getByLabelText(/search records/i);
    fireEvent.change(searchInput, { target: { value: 'Nonexistent' } });

    expect(screen.getByText('No students found')).toBeInTheDocument();
  });

  it('keeps sorting and pagination behavior intact', () => {
    const data = Array.from({ length: 11 }, (_, index) => ({
      id: index + 1,
      name: `Student ${String(11 - index).padStart(2, '0')}`,
    }));
    const columns: Column<(typeof data)[number]>[] = [
      { id: 'name', header: 'Name', accessor: 'name', sortable: true },
    ];

    render(<DataTable columns={columns} data={data} keyExtractor={(item) => item.id} />);

    fireEvent.click(screen.getByRole('button', { name: 'Name' }));
    expect(screen.getAllByRole('row').slice(1)).toHaveLength(10);
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Student 01');

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getAllByRole('row').slice(1)).toHaveLength(1);
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Student 11');
  });

  it('sorts rows when clicking a sortable column header', () => {
    render(
      <DataTable
        columns={COLUMNS}
        data={TEST_DATA}
        keyExtractor={(item) => item.id}
      />
    );

    const nameHeader = screen.getByText('Name');
    // First click: Sort ascending
    fireEvent.click(nameHeader);
    const rowsAsc = screen.getAllByRole('row');
    // Row 0 is the header, Row 1 should be Alice
    expect(rowsAsc[1]).toHaveTextContent('Alice Smith');

    // Second click: Sort descending
    fireEvent.click(nameHeader);
    const rowsDesc = screen.getAllByRole('row');
    // Row 1 should now be Diana
    expect(rowsDesc[1]).toHaveTextContent('Diana Prince');
  });

  it('sorts numeric values, keeps equal values stable, and leaves missing values last in both directions', () => {
    const data = [
      { id: 1, name: 'Missing first', score: null as number | null | undefined },
      { id: 2, name: 'Second equal', score: 2 },
      { id: 3, name: 'First equal', score: 2 },
      { id: 4, name: 'Ten', score: 10 },
      { id: 5, name: 'Missing last', score: undefined },
    ];
    const columns: Column<(typeof data)[number]>[] = [
      { id: 'name', header: 'Name', accessor: 'name' },
      { id: 'score', header: 'Score', accessor: 'score', sortable: true },
    ];

    render(<DataTable columns={columns} data={data} keyExtractor={(item) => item.id} />);

    const getNames = () =>
      screen.getAllByRole('row').slice(1).map((row) => row.querySelector('td')?.textContent);

    fireEvent.click(screen.getByRole('button', { name: 'Score' }));
    expect(getNames()).toEqual(['Second equal', 'First equal', 'Ten', 'Missing first', 'Missing last']);

    fireEvent.click(screen.getByRole('button', { name: 'Score' }));
    expect(getNames()).toEqual(['Ten', 'Second equal', 'First equal', 'Missing first', 'Missing last']);
  });

  it('sorts JSX cells using explicit primitive values', () => {
    const data = [
      { id: 1, name: 'Zara', active: true },
      { id: 2, name: 'Amy', active: false },
    ];
    const columns: Column<(typeof data)[number]>[] = [
      {
        id: 'name',
        header: 'Name',
        sortable: true,
        sortValue: (row) => row.name,
        accessor: (row) => <a href={`/students/${row.id}`}>{row.name}</a>,
      },
      {
        id: 'status',
        header: 'Status',
        sortable: true,
        sortValue: (row) => row.active,
        accessor: (row) => <span className="badge">{row.active ? 'Active' : 'Inactive'}</span>,
      },
    ];

    render(<DataTable columns={columns} data={data} keyExtractor={(item) => item.id} />);

    fireEvent.click(screen.getByRole('button', { name: 'Name' }));
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Amy', 'Zara']);

    fireEvent.click(screen.getByRole('button', { name: 'Status' }));
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Amy', 'Zara']);
  });

  it('does not make a function accessor sortable without an explicit sort value', () => {
    const columns: Column<StudentItem>[] = [
      { id: 'name', header: 'Name', sortable: true, accessor: (row) => <strong>{row.name}</strong> },
    ];

    render(<DataTable columns={columns} data={TEST_DATA} keyExtractor={(item) => item.id} />);

    expect(screen.queryByRole('button', { name: 'Name' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Name' })).not.toHaveAttribute('aria-sort');
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
  });

  it('announces the active sort direction on the column header', () => {
    render(<DataTable columns={COLUMNS} data={TEST_DATA} keyExtractor={(item) => item.id} />);

    fireEvent.click(screen.getByRole('button', { name: 'Name' }));

    expect(screen.getByRole('columnheader', { name: /name/i })).toHaveAttribute('aria-sort', 'ascending');
  });
});

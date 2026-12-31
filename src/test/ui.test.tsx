import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { db } from '../db/database';
import { interview, question, topic } from './fixtures';

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

beforeEach(async () => {
  await db.topics.add(topic('t1'));
  await db.questions.bulkAdd([question('a'), question('old', { archived: true })]);
  await db.interviews.bulkAdd([interview(), interview({ id: 'i2', candidateName: 'Alex' })]);
});

describe('pages', () => {
  it.each([
    ['/', 'Sam'],
    ['/questions', 'Question a'],
    ['/settings', 'Role Templates'],
    ['/interviews/i1/report', 'Copy AI Summary Prompt'],
    ['/compare?ids=i1,i2', 'Compare candidates'],
  ])('renders %s', async (path, text) => {
    open(path);
    expect((await screen.findAllByText(text, { exact: false })).length).toBeGreaterThan(0);
  });

  it('offers comparison after ticking two candidates', async () => {
    open('/');
    fireEvent.click(await screen.findByLabelText('Compare Sam'));
    fireEvent.click(screen.getByLabelText('Compare Alex'));
    expect(screen.getByText('Compare 2 candidates')).toBeTruthy();
  });

  it('scores a question from the keyboard and filters by answered', async () => {
    open('/interviews/i1');
    await screen.findAllByText('Question a');
    expect(screen.queryByText('Question old')).toBeNull();
    // Retry: a question is focused in an effect, just after the first render
    await waitFor(async () => {
      fireEvent.keyDown(window, { key: '4' });
      expect(await db.responses.count()).toBe(1);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Unanswered' }));
    await waitFor(() => expect(screen.queryByText('Question a')).toBeNull());
  });

  it('creates a role template', async () => {
    open('/settings');
    fireEvent.click(await screen.findByText('New template'));
    fireEvent.change(screen.getByLabelText('Template name'), { target: { value: 'Junior' } });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'T1' }));
    fireEvent.click(screen.getByText('Save template'));
    await waitFor(async () => expect(await db.templates.count()).toBe(1));
  });
});

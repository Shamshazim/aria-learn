import { bandForGrade } from '@aria/shared';

import { NotFoundError } from '@/errors';
import { DEFAULT_STUDENT_SETTINGS } from '@/mappers/student.mapper';
import type { StudentRepository } from '@/repositories/student.repository';
import type { Student } from '@/types/student';

/**
 * The student table, in memory, for route and service tests. A new child is `template` with
 * the fields it was given; `identity-app.fixture` passes Sam, so `fakeStudents()` reads as before.
 */
export function inMemoryStudents(seed: readonly Student[], template: Student): StudentRepository {
  const rows = new Map(seed.map((student) => [student.id, student]));
  let next = 100;
  const repository: StudentRepository = {
    withDb: () => repository,
    insert: (input) => {
      next += 1;
      const student: Student = {
        ...template,
        ...input,
        band: bandForGrade(input.grade),
        settings: input.settings ?? DEFAULT_STUDENT_SETTINGS,
        id: `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`,
      };
      rows.set(student.id, student);
      return Promise.resolve(student);
    },
    findById: (id) => Promise.resolve(rows.get(id) ?? null),
    deleteById: (id, parentId) => {
      const student = rows.get(id);
      // The parent scope is part of the statement in the real repository, so the fake has to
      // enforce it too — otherwise a test could pass while the SQL leaked across families.
      if (student?.parentId !== parentId) return Promise.resolve(false);
      rows.delete(id);
      return Promise.resolve(true);
    },
    requireById: (id) => {
      const student = rows.get(id);
      if (student === undefined) throw new NotFoundError('student not found');
      return Promise.resolve(student);
    },
    listByParentId: (parentId) =>
      Promise.resolve([...rows.values()].filter((student) => student.parentId === parentId)),
    // One request at a time here, so the count and the insert after it cannot interleave.
    lockFamily: () => Promise.resolve(),
    countByParentId: (parentId) =>
      Promise.resolve([...rows.values()].filter((student) => student.parentId === parentId).length),
    update: (id, changes) => {
      const current = rows.get(id);
      if (current === undefined) return Promise.resolve(null);
      const updated: Student = {
        ...current,
        ...changes,
        ...(changes.grade === undefined ? {} : { band: bandForGrade(changes.grade) }),
      };
      rows.set(id, updated);
      return Promise.resolve(updated);
    },
  };
  return repository;
}

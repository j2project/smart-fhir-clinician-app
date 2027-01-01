import { describe, expect, it } from 'vitest';
import { ASKED, accessTo, askFor, readGranted } from '../src/permissions';
import type { Part } from '../src/permissions';

const CATEGORY = 'http://terminology.hl7.org/CodeSystem/observation-category';
const access = (scope: string, part: Part) => accessTo(part, readGranted(scope));
const filters = (scope: string, part: Part) => {
  const a = readGranted(scope).get(part);
  return a?.is === 'only' ? a.filters : a?.is;
};

describe('what the app asks for', () => {
  it('R4 asks for the five permissions of the paper and the launch that fits the way in', () => {
    const five =
      'patient/Patient.r patient/AllergyIntolerance.rs patient/Condition.rs patient/MedicationRequest.rs patient/Observation.rs';
    expect(askFor('chart')).toBe(`launch ${five}`);
    expect(askFor('alone')).toBe(`launch/patient ${five}`);
  });

  it('R4 never asks for a renewal, for a change, or for who the clinician is', () =>
    expect(`${askFor('chart')} ${askFor('alone')}`).not.toMatch(
      /offline|online|openid|fhirUser|\*|write|\.[a-z]*[cud]/,
    ));
});

describe('what the server allowed', () => {
  it('R5 reads full permissions, also in the older form and for every type', () => {
    for (const scope of ['patient/Condition.rs', 'patient/Condition.read', 'patient/*.rs'])
      expect(access(scope, 'problems'), scope).toEqual({ is: 'all' });
    expect(access('patient/*.*', 'patient')).toEqual({ is: 'all' });
  });

  it('R5 takes a missing permission as “none”, for each panel', () => {
    for (const { part } of ASKED)
      expect(access('launch', part), part).toEqual({ is: 'none', why: 'missing' });
  });

  it('R5 needs the right letter: “s” to search, “r” to read the patient', () => {
    expect(access('patient/Condition.r', 'problems').is).toBe('none');
    expect(access('patient/Condition.s', 'problems').is).toBe('all');
    expect(access('patient/Patient.s', 'patient').is).toBe('none');
    expect(access('patient/Condition.write', 'problems').is).toBe('none');
    expect(access('patient/Condition.sr', 'problems').is).toBe('none');
  });

  it('R5 doesn’t count a permission for other patients, or one that only looks like ours', () => {
    for (const scope of [
      'user/Condition.rs',
      'system/Condition.rs',
      'patient/ConditionX.rs',
      'xpatient/Condition.rs',
      'patient/constructor.rs',
    ])
      expect(access(scope, 'problems').is, scope).toBe('none');
  });

  it('R5 reads “lab results only” as all of the results and none of the vital signs', () => {
    for (const value of [`${CATEGORY}|laboratory`, 'laboratory']) {
      const scope = `patient/Observation.rs?category=${value}`;
      expect(access(scope, 'results').is).toBe('all');
      expect(access(scope, 'vitals').is).toBe('none');
    }
    expect(access('patient/Observation.rs?category=other|laboratory', 'results').is).toBe('none');
  });

  it('R5 repeats a narrower permission in the search, and adds up several of them', () => {
    const one = 'patient/Condition.rs?category=x|problem-list-item',
      two = 'patient/Condition.rs?clinical-status=active&category=x|encounter-diagnosis';
    expect(filters(`${one} ${two}`, 'problems')).toEqual([
      [['category', 'x|problem-list-item']],
      [
        ['clinical-status', 'active'],
        ['category', 'x|encounter-diagnosis'],
      ],
    ]);
    expect(access(`${one} ${two}`, 'problems')).toEqual({
      is: 'part',
      limits: ['the problem list', 'clinical-status “active” and diagnoses from visits'],
    });
  });

  it('R5 keeps the rest of a narrower permission when the category fits the panel', () =>
    expect(filters('patient/Observation.rs?category=laboratory&status=final', 'results')).toEqual([
      [['status', 'final']],
    ]));

  it('R5 takes the full permission when it comes beside a narrower one', () =>
    expect(access('patient/Condition.rs?category=x patient/Condition.rs', 'problems').is).toBe(
      'all',
    ));

  it('R5 allows nothing for conditions that a search can’t repeat', () => {
    for (const query of ['_include=x', 'patient=other', 'subject=other', 'a.b=c', 'status=', '&'])
      expect(access(`patient/Condition.rs?${query}`, 'problems').is, query).toBe('none');
    expect(access('patient/Patient.r?name=x', 'patient').is).toBe('none');
  });

  it('survives an answer of any length', () =>
    expect(access(`patient/Condition.rs?${'a'.repeat(100_000)}`, 'problems').is).toBe('none'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, findMinutes, normalize } from '../server/intents.js';

const contacts = [
  { id: 'c1', name: 'Mummy', aliases: ['mummy', 'maa', 'mom', 'मम्मी', 'माँ'] },
  { id: 'c2', name: 'Boss', aliases: ['boss', 'बॉस'] },
];

const cases = [
  ['कितना जाम है?', 'jam_status'],
  ['how long is the traffic', 'jam_status'],
  ['bhai kitna time lagega, traffic bahut hai', 'jam_status'],
  ['मम्मी को बता दो मैं लेट हूँ', 'send_late'],
  ['mummy ko bata do main late hoon', 'send_late'],
  ['tell boss I will be 20 minutes late', 'send_late'],
  ['बहुत गुस्सा आ रहा है', 'calm'],
  ['I am so frustrated', 'calm'],
  ['गाना बजाओ', 'music'],
  ['play some music', 'music'],
  ['गाना बंद करो', 'music_stop'],
  ['कल कब निकलूं?', 'best_time'],
  ['when should I leave tomorrow', 'best_time'],
  ['मैं निकल गया', 'trip_start'],
  ['पहुँच गया', 'trip_end'],
  ['नमस्ते', 'greet'],
  ['blah blah', 'unknown'],
];

for (const [text, intent] of cases) {
  test(`"${text}" -> ${intent}`, () => {
    assert.equal(parse(text, contacts).intent, intent);
  });
}

test('yes / no only count when Saathi asked a question', () => {
  assert.equal(parse('हाँ', contacts, { awaiting: 'confirm_send' }).intent, 'yes');
  assert.equal(parse('haan bhej do', contacts, { awaiting: 'confirm_send' }).intent, 'yes');
  assert.equal(parse('नहीं, मत भेजो', contacts, { awaiting: 'confirm_send' }).intent, 'no');
  assert.equal(parse('mat bhejo', contacts, { awaiting: 'confirm_send' }).intent, 'no');
  assert.notEqual(parse('हाँ', contacts).intent, 'yes');
});

test('finds the contact in Hindi and English', () => {
  assert.equal(parse('मम्मी को बता दो', contacts).contact?.id, 'c1');
  assert.equal(parse('tell my boss', contacts).contact?.id, 'c2');
});

test('reads minutes from digits and words', () => {
  assert.equal(findMinutes(normalize('20 minute late')), 20);
  assert.equal(findMinutes(normalize('बीस मिनट')), 20);
  assert.equal(findMinutes(normalize('aadha ghanta')), 30);
  assert.equal(findMinutes(normalize('1 ghanta')), 60);
  assert.equal(findMinutes(normalize('kuch nahi')), null);
});

test('music station', () => {
  assert.equal(parse('कुछ शांत गाना बजाओ', contacts).station, 'calm');
  assert.equal(parse('play some party music', contacts).station, 'upbeat');
});

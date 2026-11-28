import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLanguages, parseReply, parseScript, parseName, parsePlace, parseContact, parseYesNo } from '../server/setupParse.js';
import { translit, titleCase } from '../public/js/translit.js';

test('languages from Hinglish, Devanagari and English', () => {
  assert.deepEqual(parseLanguages('Hindi aur English'), ['hi', 'en']);
  assert.deepEqual(parseLanguages('हिंदी और मराठी'), ['hi', 'mr']);
  assert.deepEqual(parseLanguages('I speak English and Tamil'), ['en', 'ta']);
  assert.deepEqual(parseLanguages('Hinglish'), ['hi', 'en']);
  assert.equal(parseLanguages('pata nahi'), null);
});

test('reply language', () => {
  assert.equal(parseReply('jaise main bolun'), 'mix');
  assert.equal(parseReply('जैसे मैं बोलूँ'), 'mix');
  assert.equal(parseReply('Hindi mein'), 'hi');
  assert.equal(parseReply('English please'), 'en');
  assert.equal(parseReply('kuch bhi'), null);
});

test('screen script', () => {
  assert.equal(parseScript('Hinglish'), 'roman');
  assert.equal(parseScript('English letters mein'), 'roman');
  assert.equal(parseScript('देवनागरी'), 'deva');
  assert.equal(parseScript('Hindi lipi'), 'deva');
  assert.equal(parseScript('poori English'), 'en');
});

test('name', () => {
  assert.equal(parseName('mera naam Adi hai'), 'adi');
  assert.equal(parseName('मेरा नाम आदि है'), 'आदि');
  assert.equal(parseName('My name is Priya Sharma'), 'priya sharma');
});

test('places', () => {
  assert.deepEqual(parsePlace('मेरा घर घाटकोपर वेस्ट में है', 'ghar'), { label: 'Ghar', area: 'घाटकोपर वेस्ट' });
  assert.deepEqual(parsePlace('office Powai mein hai', 'office'), { label: 'Office', area: 'powai' });
  assert.deepEqual(parsePlace('Gym Vidyavihar', 'p3'), { label: 'Gym', area: 'vidyavihar' });
  assert.deepEqual(parsePlace('koi nahi', 'p3'), { none: true });
});

test('contacts with nicknames', () => {
  assert.deepEqual(parseContact('Boss ka naam Rahul Mehta'), { nickname: 'Boss', name: 'rahul mehta' });
  assert.deepEqual(parseContact('दोस्त करन'), { nickname: 'Dost', name: 'करन' });
  assert.deepEqual(parseContact('मम्मी'), { nickname: 'Ghar', name: 'मम्मी' });
  assert.deepEqual(parseContact('bas'), { done: true });
  assert.deepEqual(parseContact('बस हो गया'), { done: true });
});

test('yes / no to move on', () => {
  assert.equal(parseYesNo('haan aage'), 'yes');
  assert.equal(parseYesNo('आगे'), 'yes');
  assert.equal(parseYesNo('nahi ruko'), 'no');
  assert.equal(parseYesNo('kya?'), null);
});

test('Devanagari shown in English letters', () => {
  assert.equal(titleCase(translit('घाटकोपर वेस्ट')), 'Ghatkopar West');
  assert.equal(titleCase(translit('राहुल मेहता')), 'Rahul Mehta');
  assert.equal(translit('मेरा नाम आदि है'), 'mera naam aadi hai');
  assert.equal(translit('कमल'), 'kamal');
});

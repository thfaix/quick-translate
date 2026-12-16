// Run with: gjs -m tests/test-translate.js
import {AUTO, LANGUAGES, languageName, buildRequest, parseResponse, webUrl, swapped} from '../src/lib/translate.js';

let failures = 0;
function eq(actual, expected, name) {
    const a = JSON.stringify(actual), e = JSON.stringify(expected);
    if (a !== e) {
        failures++;
        print(`FAIL ${name}: got ${a}, expected ${e}`);
    } else {
        print(`ok   ${name}`);
    }
}
function throws(fn, name) {
    try {
        fn();
        failures++;
        print(`FAIL ${name}: did not throw`);
    } catch {
        print(`ok   ${name}`);
    }
}

eq(languageName('fr'), 'French', 'name of a code');
eq(languageName('zh-CN'), 'Chinese (Simplified)', 'name of a regional code');
eq(languageName(AUTO), 'Detect language', 'name of auto');
eq(languageName('xx'), 'xx', 'unknown code stays a code');
eq(new Set(LANGUAGES.map(([c]) => c)).size, LANGUAGES.length, 'codes are unique');
eq(LANGUAGES.some(([c]) => c === AUTO), false, 'auto is not a language');

const req = buildRequest('Hello world & more?', 'auto', 'fr');
eq(req.url, 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=fr&dt=t&dj=1', 'request url');
eq(req.body, 'q=Hello%20world%20%26%20more%3F', 'request body is form-encoded');
eq(buildRequest('été', 'fr', 'en').body, 'q=%C3%A9t%C3%A9', 'request body is UTF-8');

// The shape the endpoint answers with dj=1.
const answer = {
    sentences: [
        {trans: 'Bonjour le monde. ', orig: 'Hello world. ', backend: 10},
        {trans: 'Comment vas-tu?', orig: 'How are you?', backend: 10},
    ],
    src: 'en',
    confidence: 0.98,
};
eq(parseResponse(answer), {text: 'Bonjour le monde. Comment vas-tu?', detected: 'en'}, 'joins sentences');
eq(parseResponse(JSON.stringify(answer)).text, 'Bonjour le monde. Comment vas-tu?', 'parses a string');
eq(parseResponse({sentences: [{trans: 'a'}, {translit: 'x'}]}), {text: 'a', detected: null}, 'skips sentences without text');
throws(() => parseResponse({error: 'nope'}), 'no sentences throws');
throws(() => parseResponse('<html>'), 'not JSON throws');

eq(webUrl('a b', 'auto', 'fr'), 'https://translate.google.com/?sl=auto&tl=fr&op=translate&text=a%20b', 'web url');
eq(webUrl('', 'en', 'de'), 'https://translate.google.com/?sl=en&tl=de&op=translate', 'web url without text');

eq(swapped('en', 'fr', null, 'Hi', 'Salut'), {from: 'fr', to: 'en', input: 'Salut'}, 'swap languages and texts');
eq(swapped(AUTO, 'fr', 'de', 'Hallo', 'Bonjour'), {from: 'fr', to: 'de', input: 'Bonjour'}, 'swap uses the detected language');
eq(swapped(AUTO, 'fr', null, 'Hallo', ''), null, 'no swap without a detected language');
eq(swapped('en', 'fr', null, 'Hi', ''), {from: 'fr', to: 'en', input: 'Hi'}, 'swap keeps the input without output');

if (failures) {
    print(`${failures} failed`);
    imports.system.exit(1);
}
print('all passed');

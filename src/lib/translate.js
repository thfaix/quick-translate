// The Google Translate side, kept free of GNOME Shell imports so the tests
// can run it with plain gjs: the languages, the request and its response.
//
// SPDX-License-Identifier: GPL-2.0-or-later

// The free endpoint of Google's own web widgets: no API key, but no service
// guarantee either. dj=1 asks for a JSON object instead of nested arrays.
export const ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
export const WEB_URL = 'https://translate.google.com/';
export const AUTO = 'auto';

// Google Translate's languages, by name.
export const LANGUAGES = [
    ['af', 'Afrikaans'], ['sq', 'Albanian'], ['am', 'Amharic'], ['ar', 'Arabic'],
    ['hy', 'Armenian'], ['az', 'Azerbaijani'], ['eu', 'Basque'], ['be', 'Belarusian'],
    ['bn', 'Bengali'], ['bs', 'Bosnian'], ['bg', 'Bulgarian'], ['ca', 'Catalan'],
    ['ceb', 'Cebuano'], ['zh-CN', 'Chinese (Simplified)'], ['zh-TW', 'Chinese (Traditional)'],
    ['co', 'Corsican'], ['hr', 'Croatian'], ['cs', 'Czech'], ['da', 'Danish'],
    ['nl', 'Dutch'], ['en', 'English'], ['eo', 'Esperanto'], ['et', 'Estonian'],
    ['tl', 'Filipino'], ['fi', 'Finnish'], ['fr', 'French'], ['fy', 'Frisian'],
    ['gl', 'Galician'], ['ka', 'Georgian'], ['de', 'German'], ['el', 'Greek'],
    ['gu', 'Gujarati'], ['ht', 'Haitian Creole'], ['ha', 'Hausa'], ['haw', 'Hawaiian'],
    ['he', 'Hebrew'], ['hi', 'Hindi'], ['hmn', 'Hmong'], ['hu', 'Hungarian'],
    ['is', 'Icelandic'], ['ig', 'Igbo'], ['id', 'Indonesian'], ['ga', 'Irish'],
    ['it', 'Italian'], ['ja', 'Japanese'], ['jv', 'Javanese'], ['kn', 'Kannada'],
    ['kk', 'Kazakh'], ['km', 'Khmer'], ['rw', 'Kinyarwanda'], ['ko', 'Korean'],
    ['ku', 'Kurdish'], ['ky', 'Kyrgyz'], ['lo', 'Lao'], ['la', 'Latin'],
    ['lv', 'Latvian'], ['lt', 'Lithuanian'], ['lb', 'Luxembourgish'], ['mk', 'Macedonian'],
    ['mg', 'Malagasy'], ['ms', 'Malay'], ['ml', 'Malayalam'], ['mt', 'Maltese'],
    ['mi', 'Maori'], ['mr', 'Marathi'], ['mn', 'Mongolian'], ['my', 'Myanmar (Burmese)'],
    ['ne', 'Nepali'], ['no', 'Norwegian'], ['ny', 'Nyanja (Chichewa)'], ['or', 'Odia (Oriya)'],
    ['ps', 'Pashto'], ['fa', 'Persian'], ['pl', 'Polish'], ['pt', 'Portuguese'],
    ['pa', 'Punjabi'], ['ro', 'Romanian'], ['ru', 'Russian'], ['sm', 'Samoan'],
    ['gd', 'Scots Gaelic'], ['sr', 'Serbian'], ['st', 'Sesotho'], ['sn', 'Shona'],
    ['sd', 'Sindhi'], ['si', 'Sinhala'], ['sk', 'Slovak'], ['sl', 'Slovenian'],
    ['so', 'Somali'], ['es', 'Spanish'], ['su', 'Sundanese'], ['sw', 'Swahili'],
    ['sv', 'Swedish'], ['tg', 'Tajik'], ['ta', 'Tamil'], ['tt', 'Tatar'],
    ['te', 'Telugu'], ['th', 'Thai'], ['tr', 'Turkish'], ['tk', 'Turkmen'],
    ['uk', 'Ukrainian'], ['ur', 'Urdu'], ['ug', 'Uyghur'], ['uz', 'Uzbek'],
    ['vi', 'Vietnamese'], ['cy', 'Welsh'], ['xh', 'Xhosa'], ['yi', 'Yiddish'],
    ['yo', 'Yoruba'], ['zu', 'Zulu'],
];

// The name of a language code, 'Detect language' for auto, or the code
// itself when Google answers with one this list lacks.
export function languageName(code) {
    if (code === AUTO)
        return 'Detect language';
    return LANGUAGES.find(([c]) => c === code)?.[1] ?? code;
}

// A URL query string; gjs has no URLSearchParams.
function query(params) {
    return Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

// The POST request for a translation: the languages in the URL, the text in
// the body, so long texts fit.
export function buildRequest(text, from, to) {
    return {
        url: `${ENDPOINT}?${query({client: 'gtx', sl: from, tl: to, dt: 't', dj: '1'})}`,
        body: `q=${encodeURIComponent(text)}`,
    };
}

// The translated text and the source language Google detected (or null),
// from the endpoint's JSON answer. Throws on an answer without sentences.
export function parseResponse(json) {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    if (!Array.isArray(data?.sentences))
        throw new Error('Unexpected answer from Google Translate');
    const text = data.sentences.map(s => s.trans ?? '').join('');
    return {text, detected: typeof data.src === 'string' ? data.src : null};
}

// The same translation on the Google Translate website.
export function webUrl(text, from, to) {
    const params = {sl: from, tl: to, op: 'translate'};
    if (text)
        params.text = text;
    return `${WEB_URL}?${query(params)}`;
}

// After a swap: the new source, target and input. A detected language stands
// in for auto; without one there is nothing to swap to.
export function swapped(from, to, detected, input, output) {
    const source = from === AUTO ? detected : from;
    if (!source)
        return null;
    return {from: to, to: source, input: output || input};
}

//! The response system (`AI_ResponseSystem.cpp`): the talker scripts' criteria, rules and responses (`scripts/talker/response_rules.txt`
//! and what it includes), and the search for the response to a concept spoken with a set of criteria: every rule is scored against the
//! set (each criterion's weight when it matches, the rule thrown out when a required one does not), the best scoring rules are drawn from,
//! and the rule's response group picks one of its responses by weight, using each up before repeating one (unless `permitrepeats`).

use std::collections::HashMap;

/// One criterion: a key of the set and how its value must compare (`ComputeMatcher`), or a group of other criteria.
#[derive(Debug, Clone)]
struct Criterion {
    name: String,
    value: String,
    required: bool,
    weight: f32,
    sub: Vec<usize>,
    matcher: Matcher,
}

#[derive(Debug, Clone, Default)]
struct Matcher {
    usemin: bool,
    minequals: bool,
    minval: f32,
    usemax: bool,
    maxequals: bool,
    maxval: f32,
    notequal: bool,
    isnumeric: bool,
    token: String,
}

/// A response of a group: its kind (`scene`, `speak`, `sentence`, `response`...), its value, its weight; and whether it is shown first or
/// last of the group's (`displayfirst`, `displaylast`).
#[derive(Debug, Clone)]
pub struct Response {
    pub kind: String,
    pub value: String,
    pub weight: f32,
    first: bool,
    last: bool,
    /// The round of the group's using-up it was last picked in.
    depletion: u32,
}

#[derive(Debug, Clone)]
struct Group {
    responses: Vec<Response>,
    deplete_before_repeat: bool,
    sequential: bool,
    norepeat: bool,
    enabled: bool,
    depletion: u32,
    /// The response groups' parameters a scene is played with: how likely it is to be said at all (`odds`, 0..100).
    odds: Option<u32>,
}

#[derive(Debug, Clone)]
struct Rule {
    criteria: Vec<usize>,
    responses: Vec<usize>,
    /// `applyContext "Name:value:seconds"`: what saying it adds to the speaker's criteria for a while.
    contexts: Vec<String>,
    match_once: bool,
    enabled: bool,
}

/// A response system: every criterion, response group and rule of the talker scripts.
#[derive(Debug, Clone, Default)]
pub struct ResponseSystem {
    criteria: Vec<Criterion>,
    criterion_index: HashMap<String, usize>,
    groups: Vec<Group>,
    group_index: HashMap<String, usize>,
    rules: Vec<Rule>,
    enumerations: HashMap<String, f32>,
    instanced: u32,
}

/// What a concept was answered with: the response (a scene, a sound...), and the contexts the rule applies to its speaker.
#[derive(Debug, Clone, PartialEq)]
pub struct Answer {
    pub kind: String,
    pub value: String,
    pub contexts: Vec<String>,
}

/// The script's tokens with, for each, whether it starts a new line (the engine's TokenWaiting: whether more of a line is left).
struct Tokens {
    tokens: Vec<(String, bool)>,
    at: usize,
}

impl Tokens {
    /// COM_Parse as the response system reads its files: `//` comments, quoted strings, `{ } ( ) '` alone.
    fn new(text: &str) -> Tokens {
        let b = text.as_bytes();
        let mut tokens = Vec::new();
        let (mut i, mut line_start) = (0usize, true);
        while i < b.len() {
            let c = b[i];
            if c == b'\n' {
                line_start = true;
                i += 1;
                continue;
            }
            if c.is_ascii_whitespace() {
                i += 1;
                continue;
            }
            if c == b'/' && b.get(i + 1) == Some(&b'/') {
                while i < b.len() && b[i] != b'\n' {
                    i += 1;
                }
                continue;
            }
            let start_of_line = line_start;
            line_start = false;
            if c == b'"' {
                let s = i + 1;
                i += 1;
                while i < b.len() && b[i] != b'"' {
                    i += 1;
                }
                tokens.push((String::from_utf8_lossy(&b[s..i.min(b.len())]).into_owned(), start_of_line));
                i += 1;
                continue;
            }
            if matches!(c, b'{' | b'}' | b'(' | b')' | b'\'') {
                tokens.push(((c as char).to_string(), start_of_line));
                i += 1;
                continue;
            }
            let s = i;
            while i < b.len() && !b[i].is_ascii_whitespace() && !matches!(b[i], b'{' | b'}' | b'(' | b')' | b'\'' | b'"') {
                if b[i] == b'/' && b.get(i + 1) == Some(&b'/') {
                    break;
                }
                i += 1;
            }
            tokens.push((String::from_utf8_lossy(&b[s..i]).into_owned(), start_of_line));
        }
        Tokens { tokens, at: 0 }
    }
    fn next(&mut self) -> Option<String> {
        let t = self.tokens.get(self.at).map(|t| t.0.clone());
        if t.is_some() {
            self.at += 1;
        }
        t
    }
    fn unget(&mut self) {
        self.at = self.at.saturating_sub(1);
    }
    /// Whether another token waits on the line just read.
    fn waiting(&self) -> bool {
        self.tokens.get(self.at).is_some_and(|t| !t.1)
    }
}

fn is_root(t: &str) -> bool {
    ["#include", "response", "enumeration", "criteria", "criterion", "rule"].iter().any(|r| t.eq_ignore_ascii_case(r))
}

/// `atof`: the number a text starts with (0 when none).
fn atof(s: &str) -> f32 {
    let s = s.trim_start();
    let mut end = 0;
    let b = s.as_bytes();
    let mut seen_dot = false;
    let mut seen_e = false;
    while end < b.len() {
        let c = b[end];
        let ok = c.is_ascii_digit()
            || ((c == b'-' || c == b'+') && (end == 0 || matches!(b[end - 1], b'e' | b'E')))
            || (c == b'.' && !seen_dot && !seen_e)
            || ((c == b'e' || c == b'E') && !seen_e && end > 0);
        if !ok {
            break;
        }
        if c == b'.' {
            seen_dot = true;
        }
        if c == b'e' || c == b'E' {
            seen_e = true;
        }
        end += 1;
    }
    s[..end].parse::<f32>().or_else(|_| s[..end].trim_end_matches(['e', 'E', '+', '-']).parse::<f32>()).unwrap_or(0.0)
}

fn appears_numeric(token: &str) -> bool {
    atof(token) != 0.0 || token.chars().all(|c| c == '0')
}

impl ResponseSystem {
    /// Reads a talker script and what it includes (`#include "talker/tf.txt"`, from `scripts/`); `read` gives a file's text by its path.
    pub fn load(base: &str, read: &dyn Fn(&str) -> Option<String>) -> ResponseSystem {
        let mut sys = ResponseSystem::default();
        let mut included = std::collections::HashSet::new();
        sys.load_file(base, read, &mut included);
        sys
    }

    fn load_file(&mut self, path: &str, read: &dyn Fn(&str) -> Option<String>, included: &mut std::collections::HashSet<String>) {
        let key = path.replace('\\', "/").to_ascii_lowercase();
        if !included.insert(key.clone()) {
            return;
        }
        let Some(text) = read(&key) else { return };
        let mut t = Tokens::new(&text);
        while let Some(tok) = t.next() {
            match tok.to_ascii_lowercase().as_str() {
                "#include" => {
                    if let Some(file) = t.next() {
                        self.load_file(&format!("scripts/{file}"), read, included);
                    }
                }
                "response" => self.parse_response(&mut t),
                "criterion" | "criteria" => {
                    if let Some(name) = t.next() {
                        self.parse_criterion(&name, &mut t);
                    }
                }
                "enumeration" => self.parse_enumeration(&mut t),
                "rule" => self.parse_rule(&mut t),
                _ => {}
            }
        }
    }

    fn parse_enumeration(&mut self, t: &mut Tokens) {
        let Some(name) = t.next() else { return };
        if t.next().as_deref() != Some("{") {
            return;
        }
        while let Some(key) = t.next() {
            if key == "}" || key.is_empty() {
                break;
            }
            let value = atof(&t.next().unwrap_or_default());
            self.enumerations.entry(format!("[{name}::{key}]").to_ascii_lowercase()).or_insert(value);
        }
    }

    fn lookup_enumeration(&self, name: &str) -> Option<f32> {
        self.enumerations.get(&name.to_ascii_lowercase()).copied()
    }

    fn parse_criterion(&mut self, name: &str, t: &mut Tokens) -> Option<usize> {
        let mut c = Criterion { name: String::new(), value: String::new(), required: false, weight: 1.0, sub: Vec::new(), matcher: Matcher::default() };
        let mut gotbody = false;
        while t.waiting() || !gotbody {
            let Some(tok) = t.next() else { break };
            if is_root(&tok) {
                t.unget();
                break;
            }
            if tok == "{" {
                gotbody = true;
                while let Some(s) = t.next() {
                    if s == "}" {
                        break;
                    }
                    if let Some(&i) = self.criterion_index.get(&s.to_ascii_lowercase()) {
                        c.sub.push(i);
                    }
                }
                continue;
            } else if tok.eq_ignore_ascii_case("required") {
                c.required = true;
            } else if tok.eq_ignore_ascii_case("weight") {
                c.weight = atof(&t.next().unwrap_or_default());
            } else {
                c.name = tok;
                c.value = t.next().unwrap_or_default();
                gotbody = true;
            }
        }
        if c.sub.is_empty() {
            c.matcher = self.matcher(&c.value);
        }
        let key = name.to_ascii_lowercase();
        if self.criterion_index.contains_key(&key) {
            return None;
        }
        self.criteria.push(c);
        self.criterion_index.insert(key, self.criteria.len() - 1);
        Some(self.criteria.len() - 1)
    }

    /// ComputeMatcher: `>`/`<` (with `=`) bounds, `!` not equal, numbers or strings; an `[enum::name]` as its number.
    fn matcher(&self, s: &str) -> Matcher {
        let mut m = Matcher::default();
        let (mut gt, mut lt, mut eq, mut nt) = (false, false, false, false);
        let mut raw = String::new();
        let mut token = String::new();
        let chars: Vec<char> = s.chars().chain(std::iter::once('\0')).collect();
        for &ch in &chars {
            match ch {
                '>' => gt = true,
                '<' => lt = true,
                '=' => eq = true,
                '!' => nt = true,
                ',' | '\0' => {
                    token = if raw.starts_with('[') {
                        self.lookup_enumeration(&raw).map(|f| format!("{f:.6}")).unwrap_or_else(|| raw.clone())
                    } else {
                        raw.clone()
                    };
                    if gt {
                        m.usemin = true;
                        m.minequals = eq;
                        m.minval = atof(&token);
                        m.isnumeric = true;
                    } else if lt {
                        m.usemax = true;
                        m.maxequals = eq;
                        m.maxval = atof(&token);
                        m.isnumeric = true;
                    } else {
                        m.notequal = nt;
                        m.isnumeric = appears_numeric(&token);
                    }
                    gt = false;
                    lt = false;
                    eq = false;
                    nt = false;
                    raw.clear();
                }
                c => raw.push(c),
            }
        }
        m.token = token;
        m
    }

    /// CompareUsingMatcher.
    fn compare(&self, value: &str, m: &Matcher) -> bool {
        let v = if value.starts_with('[') { self.lookup_enumeration(value).unwrap_or(0.0) } else { atof(value) };
        let mut bounds = 0;
        if m.usemin {
            if (m.minequals && v < m.minval) || (!m.minequals && v <= m.minval) {
                return false;
            }
            bounds += 1;
        }
        if m.usemax {
            if (m.maxequals && v > m.maxval) || (!m.maxequals && v >= m.maxval) {
                return false;
            }
            bounds += 1;
        }
        if bounds >= 1 {
            return true;
        }
        if m.notequal {
            return if m.isnumeric { v != atof(&m.token) } else { !value.eq_ignore_ascii_case(&m.token) };
        }
        if m.isnumeric {
            return !value.is_empty() && v == atof(&m.token);
        }
        value.eq_ignore_ascii_case(&m.token)
    }

    fn parse_response(&mut self, t: &mut Tokens) {
        let Some(name) = t.next() else { return };
        let mut g = Group { responses: Vec::new(), deplete_before_repeat: true, sequential: false, norepeat: false, enabled: true, depletion: 1, odds: None };
        while let Some(tok) = t.next() {
            if is_root(&tok) {
                t.unget();
                break;
            }
            if tok == "{" {
                while let Some(s) = t.next() {
                    if s == "}" {
                        break;
                    }
                    match s.to_ascii_lowercase().as_str() {
                        "permitrepeats" => g.deplete_before_repeat = false,
                        "sequential" => g.sequential = true,
                        "norepeat" => g.norepeat = true,
                        _ => self.parse_one_response(&s, &mut g, t),
                    }
                }
                break;
            }
            // (the group's own parameters, before its braces or on its line: a one-line response)
            if self.group_param(&tok, &mut g, t) {
                continue;
            }
            self.parse_one_response(&tok, &mut g, t);
        }
        self.groups.push(g);
        self.group_index.insert(name.to_ascii_lowercase(), self.groups.len() - 1);
    }

    /// A response group's parameter (predelay, nodelay, odds...): whether `tok` was one.
    fn group_param(&self, tok: &str, g: &mut Group, t: &mut Tokens) -> bool {
        match tok.to_ascii_lowercase().as_str() {
            "predelay" | "delay" | "respeakdelay" | "weapondelay" | "soundlevel" => {
                t.next();
                true
            }
            // (ParseOneResponse / ParseResponse read a token after nodelay as well)
            "nodelay" => {
                t.next();
                true
            }
            "defaultdelay" | "speakonce" | "noscene" | "stop_on_nonidle" => true,
            "odds" => {
                g.odds = Some(atof(&t.next().unwrap_or_default()).clamp(0.0, 100.0) as u32);
                true
            }
            _ => false,
        }
    }

    fn parse_one_response(&mut self, kind: &str, g: &mut Group, t: &mut Tokens) {
        let kind = kind.to_ascii_lowercase();
        if !["speak", "sentence", "scene", "response", "print"].contains(&kind.as_str()) {
            return;
        }
        let value = t.next().unwrap_or_default();
        let mut r = Response { kind, value, weight: 1.0, first: false, last: false, depletion: 0 };
        while t.waiting() {
            let Some(tok) = t.next() else { break };
            match tok.to_ascii_lowercase().as_str() {
                "weight" => r.weight = atof(&t.next().unwrap_or_default()),
                "displayfirst" => r.first = true,
                "displaylast" => r.last = true,
                _ => {
                    self.group_param(&tok, g, t);
                }
            }
        }
        g.responses.push(r);
    }

    fn parse_rule(&mut self, t: &mut Tokens) {
        let Some(name) = t.next() else { return };
        if t.next().as_deref() != Some("{") {
            return;
        }
        let mut rule = Rule { criteria: Vec::new(), responses: Vec::new(), contexts: Vec::new(), match_once: false, enabled: true };
        let mut valid = true;
        while let Some(tok) = t.next() {
            if tok == "}" || tok.is_empty() {
                break;
            }
            match tok.to_ascii_lowercase().as_str() {
                "matchonce" => rule.match_once = true,
                "applycontexttoworld" => {}
                "applycontext" => rule.contexts.extend(t.next()),
                "response" => {
                    while t.waiting() {
                        let r = t.next().unwrap_or_default();
                        match self.group_index.get(&r.to_ascii_lowercase()) {
                            Some(&i) => rule.responses.push(i),
                            None => valid = false,
                        }
                    }
                }
                "criteria" | "criterion" => {
                    while t.waiting() {
                        let c = t.next().unwrap_or_default();
                        match self.criterion_index.get(&c.to_ascii_lowercase()) {
                            Some(&i) => rule.criteria.push(i),
                            None => valid = false,
                        }
                    }
                }
                _ => {
                    // an in-line criterion
                    self.instanced += 1;
                    let generated = format!("[{name}{:03}]", self.instanced);
                    t.unget();
                    if let Some(i) = self.parse_criterion(&generated, t) {
                        rule.criteria.push(i);
                    }
                }
            }
        }
        if valid {
            self.rules.push(rule);
        }
    }

    /// ScoreCriteriaAgainstRuleCriteria: the criterion's weight (times the set's weight for the key) when it matches; `exclude` when a
    /// required one does not.
    fn score_criterion(&self, set: &[(String, String, f32)], i: usize, exclude: &mut bool) -> f32 {
        let c = &self.criteria[i];
        if !c.sub.is_empty() {
            let mut score = 0.0;
            for &s in &c.sub {
                let mut ex = false;
                score += self.score_criterion(set, s, &mut ex);
            }
            *exclude = c.required && score == 0.0;
            return score * c.weight;
        }
        *exclude = false;
        let found = set.iter().find(|(k, _, _)| k.eq_ignore_ascii_case(&c.name));
        let value = found.map(|f| f.1.as_str()).unwrap_or("");
        if self.compare(value, &c.matcher) {
            found.map_or(1.0, |f| f.2) * c.weight
        } else {
            if c.required {
                *exclude = true;
            }
            0.0
        }
    }

    fn score_rule(&self, set: &[(String, String, f32)], rule: &Rule) -> f32 {
        if !rule.enabled {
            return 0.0;
        }
        let mut score = 0.0;
        for &c in &rule.criteria {
            let mut exclude = false;
            score += self.score_criterion(set, c, &mut exclude);
            if exclude {
                return 0.0;
            }
        }
        score
    }

    /// The response to a criteria set (`concept` among them, weight 5 as AI_Speech gives it): FindBestMatchingRule, then a response of its
    /// groups. `random` gives a number in 0..1. None when no rule matches or its responses are used up for good.
    pub fn find(&mut self, set: &[(String, String, f32)], random: &mut dyn FnMut() -> f32) -> Option<Answer> {
        let mut best = 0.001f32;
        let mut bucket: Vec<usize> = Vec::new();
        for (i, rule) in self.rules.iter().enumerate() {
            let score = self.score_rule(set, rule);
            if score >= best {
                if score != best {
                    best = score;
                    bucket.clear();
                }
                bucket.push(i);
            }
        }
        if bucket.is_empty() {
            return None;
        }
        let pick = bucket[((random() * bucket.len() as f32) as usize).min(bucket.len() - 1)];
        let contexts = self.rules[pick].contexts.clone();
        if self.rules[pick].match_once {
            self.rules[pick].enabled = false;
        }
        // (a rule with several response groups: one of them at random)
        let groups = self.rules[pick].responses.clone();
        if groups.is_empty() {
            return None;
        }
        let g = groups[((random() * groups.len() as f32) as usize).min(groups.len() - 1)];
        let (kind, value) = self.resolve(g, random, 0)?;
        Some(Answer { kind, value, contexts })
    }

    /// A group's response, following one that names another group (`response OtherGroup`).
    fn resolve(&mut self, g: usize, random: &mut dyn FnMut() -> f32, depth: u32) -> Option<(String, String)> {
        if depth > 8 {
            return None;
        }
        // (odds: how often the group says anything at all)
        if let Some(odds) = self.groups[g].odds {
            if random() * 100.0 > odds as f32 {
                return None;
            }
        }
        let slot = self.select(g, random)?;
        let r = self.groups[g].responses[slot].clone();
        if r.kind == "response" {
            let next = *self.group_index.get(&r.value.to_ascii_lowercase())?;
            return self.resolve(next, random, depth + 1);
        }
        Some((r.kind, r.value))
    }

    /// SelectWeightedResponseFromResponseGroup: by weight among those not used this round (a `displayfirst` one first, a `displaylast` one
    /// last), the round starting again once all are used (a `norepeat` group then says nothing more); `sequential` in order.
    fn select(&mut self, g: usize, random: &mut dyn FnMut() -> f32) -> Option<usize> {
        let group = &mut self.groups[g];
        if !group.enabled || group.responses.is_empty() {
            return None;
        }
        let check = group.deplete_before_repeat;
        if check && !group.responses.iter().any(|r| r.depletion != group.depletion) {
            group.depletion += 1;
            if group.norepeat {
                group.enabled = false;
                return None;
            }
        }
        let round = group.depletion;
        let mut slot: Option<usize> = None;
        if group.sequential {
            slot = group.responses.iter().position(|r| !check || r.depletion != round);
        }
        if slot.is_none() && check {
            if let Some(i) = group.responses.iter().position(|r| r.first && r.depletion != round) {
                slot = Some(i);
            } else if let Some(i) = group.responses.iter().position(|r| r.last && r.depletion != round) {
                // (the last one once it alone is left)
                if !group.responses.iter().enumerate().any(|(j, r)| j != i && r.depletion != round && !r.last) {
                    slot = Some(i);
                }
            }
        }
        if slot.is_none() {
            let mut total = 0.0f32;
            for (i, r) in group.responses.iter().enumerate() {
                if check && (r.depletion == round || r.last) {
                    continue;
                }
                if total == 0.0 {
                    slot = Some(i);
                }
                total += r.weight;
                if total == 0.0 || random() * total < r.weight {
                    slot = Some(i);
                }
            }
        }
        if let Some(i) = slot {
            group.responses[i].depletion = round;
        }
        slot
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RULES: &str = r#"
criterion "ConceptFireWeapon" "Concept" "TLK_FIREWEAPON" required
criterion "IsScout" "playerclass" "Scout" "required"
criterion "IsHeavy" "playerclass" "Heavy" "required"
criterion "IsWeaponPrimary" "weaponmode" "primary" required
criterion "IsNotDisguised" "disguised" "!=1" required
criterion "HealthLow" "playerhealthfrac" "<0.5" required
criterion "20PercentChance" "randomnum" ">=80" required
Response PlayerExpressionAttackScout
{
	scene "scenes/player/scout/low/attack01.vcd"
}
Rule PlayerExpressionAttackScout
{
	criteria ConceptFireWeapon IsScout
	ApplyContext "ScoutFired:1:7"
	Response PlayerExpressionAttackScout
}
Response ScoutPrimaryLow
{
	scene "a.vcd"
	scene "b.vcd" weight 2
}
Rule ScoutPrimaryLow
{
	criteria ConceptFireWeapon IsScout IsWeaponPrimary HealthLow
	Response ScoutPrimaryLow
}
"#;

    fn set(pairs: &[(&str, &str)]) -> Vec<(String, String, f32)> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string(), if k.eq_ignore_ascii_case("concept") { 5.0 } else { 1.0 })).collect()
    }

    #[test]
    fn best_rule_and_its_scene() {
        let mut sys = ResponseSystem::load("scripts/talker/response_rules.txt", &|_| Some(RULES.to_string()));
        let mut r = || 0.0f32;
        let a = sys.find(&set(&[("concept", "TLK_FIREWEAPON"), ("playerclass", "Scout"), ("weaponmode", "primary"), ("playerhealthfrac", "1.000")]), &mut r).unwrap();
        assert_eq!(a.value, "scenes/player/scout/low/attack01.vcd");
        assert_eq!(a.contexts, vec!["ScoutFired:1:7".to_string()]);
        // (more criteria matched wins: the low health rule)
        let b = sys.find(&set(&[("concept", "TLK_FIREWEAPON"), ("playerclass", "Scout"), ("weaponmode", "primary"), ("playerhealthfrac", "0.300")]), &mut r).unwrap();
        assert!(b.value == "a.vcd" || b.value == "b.vcd");
        // (no rule for a heavy's concept here; nor without the concept)
        assert!(sys.find(&set(&[("concept", "TLK_FIREWEAPON"), ("playerclass", "Heavy")]), &mut r).is_none());
    }

    #[test]
    fn responses_are_used_up_before_repeating() {
        let mut sys = ResponseSystem::load("x", &|_| Some(RULES.to_string()));
        let s = set(&[("concept", "TLK_FIREWEAPON"), ("playerclass", "Scout"), ("weaponmode", "primary"), ("playerhealthfrac", "0.1")]);
        let mut r = || 0.99f32;
        let one = sys.find(&s, &mut r).unwrap().value;
        let two = sys.find(&s, &mut r).unwrap().value;
        assert_ne!(one, two);
    }

    #[test]
    fn matchers() {
        let sys = ResponseSystem::default();
        assert!(sys.compare("0.3", &sys.matcher("<0.5")));
        assert!(!sys.compare("0.5", &sys.matcher("<0.5")));
        assert!(sys.compare("85", &sys.matcher(">=80")));
        assert!(sys.compare("0", &sys.matcher("!=1")));
        assert!(!sys.compare("1", &sys.matcher("!=1")));
        assert!(sys.compare("", &sys.matcher("!=1")));
        assert!(sys.compare("scout", &sys.matcher("Scout")));
        assert!(sys.compare("0.6", &sys.matcher(">0.5,<0.75")));
    }
}

#[cfg(test)]
mod game_files {
    use super::*;

    /// The game's own talker scripts (TALKER_DIR: a folder holding scripts/talker/...): each class's attack expression for firing.
    #[test]
    #[ignore]
    fn the_games_rules() {
        let Ok(dir) = std::env::var("TALKER_DIR") else { return };
        let read = |p: &str| -> Option<String> {
            let want = p.to_ascii_lowercase();
            let path = std::path::Path::new(&dir).join(&want);
            std::fs::read(path).ok().map(|b| String::from_utf8_lossy(&b).into_owned())
        };
        let mut sys = ResponseSystem::load("scripts/talker/response_rules.txt", &read);
        eprintln!("{} criteria, {} groups, {} rules", sys.criteria.len(), sys.groups.len(), sys.rules.len());
        let mut seed = 7u32;
        let mut r = move || { seed = seed.wrapping_mul(1103515245).wrapping_add(12345); (seed >> 8) as f32 / (1u32 << 24) as f32 };
        for class in ["Scout", "Soldier", "Heavy", "Pyro", "Demoman", "Medic", "Sniper", "Spy", "Engineer"] {
            let base = |concept: &str, extra: &[(&str, &str)]| -> Vec<(String, String, f32)> {
                let mut v = vec![("concept".to_string(), concept.to_string(), 5.0), ("playerclass".into(), class.into(), 1.0), ("weaponmode".into(), "primary".into(), 1.0),
                    ("randomnum".into(), "50".into(), 1.0), ("playerhealthfrac".into(), "1.000".into(), 1.0), ("disguised".into(), "0".into(), 1.0), ("OnRedTeam".into(), "1".into(), 1.0)];
                v.extend(extra.iter().map(|(k, x)| (k.to_string(), x.to_string(), 1.0)));
                v
            };
            let fire = sys.find(&base("TLK_FIREWEAPON", &[]), &mut r);
            let pain = sys.find(&base("TLK_PLAYER_PAIN", &[("damagecritical", "1")]), &mut r);
            let medic = sys.find(&base("TLK_PLAYER_MEDIC", &[]), &mut r);
            let cheers = sys.find(&base("TLK_PLAYER_CHEERS", &[]), &mut r);
            eprintln!("{class}: fire {:?} | pain {:?} | medic {:?} | cheers {:?}", fire.map(|a| a.value), pain.map(|a| a.value), medic.map(|a| a.value), cheers.map(|a| a.value));
        }
    }
}

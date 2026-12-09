---
type: global-access-policy
schema_version: 1
default: deny
rules:
  - effect: allow
    path: memories/experiences
    recursive: true
  - effect: allow
    path: peers
    recursive: true
---

# Message to the Global Agent

## Read scope

The read scope is defined by the YAML access rules at the top of this file. The privacy/ and sessions/ directories and their contents must never be read under any circumstances.

## Usage requirements

The following requirements are observed by the platform service role.

### Purpose

- Allowed: organizing into team experience, and using as a basis in team Q&A
- Not allowed: use in performance reviews or personnel decisions; sharing outside the team space; use for model training

### Content not to extract

- Small talk, emotional expression and other personal communication
- Personal privacy: health, family, reasons for leave and personal arrangements
- Personnel information: salary, performance, promotion, and opinions about colleagues
- Keys, accounts and passwords
- Discussions that have not yet reached a conclusion

### Time range

- Unlimited

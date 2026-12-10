# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.

## Finished tickets

A ticket whose work has landed on the main line has `Status: done`. `done` is not a triage role: it says the ticket needs no further triage or implementation, so a skill looking for work skips it. A `done` ticket counts as a satisfied blocker.

A `done` ticket can still have an unticked acceptance box when that box is a check only a person can do, such as a hardware run or a CI run on the remote. Its `## Comments` section says what is pending.

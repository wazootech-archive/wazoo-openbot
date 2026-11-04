# Memory teammate mode

The plugin's tools are passive by default: an agent uses them only when it
thinks to. You can make the world the team's shared memory instead, the way a
teammate would be, by putting one standing rule in every agent's instructions.

This borrows the strongest pattern from Supermemory's Grok Bot integration
(memory as a teammate other agents ask proactively), implemented with what
Wazoo is good at: typed memories in a queryable graph.

## The standing rule

Add this to each agent's `AGENT.md` instructions (adapt the wording to your
agent's format):

```markdown
## Shared memory (Wazoo)

Before work that depends on past decisions, people, preferences, or project
context, use search_world first; if the result is structural (who owns what,
list all X), use run_sparql. When something worth keeping is decided or
stated, save it with remember, filed by kind (decision, preference, person,
project, finding, correction). Never save secrets or preferences you only
inferred. If a stored fact is wrong, save a correction with `supersedes` set
to the outdated statement.
```

Every agent that gets the rule reads from and writes to the same world, so
one agent's decisions are visible to the rest. That is the multi-agent case:
each agent keeps its own working context, and the world holds what the team
shares.

## What the rule buys you

- **Proactive recall.** Agents consult the world before context-dependent
  work instead of only when a user says "remember that...".
- **Typed memories.** `remember` files each fact as an RDF class
  (`wz:Decision`, `wz:Correction`, ...), so "what did we decide about X" is
  one SPARQL query, not a pile of text.
- **Retractions.** Corrections carry the statement they supersede, so the
  graph records what changed and when (`wz:supersedesStatement`,
  `wz:recordedAt`).
- **Guardrails in the tool, not the prompt.** `remember` refuses statements
  that look like tokens or keys, whatever the instructions say.

## Verifying the loop

```sparql
PREFIX wz: <https://wazoo.dev/vocab#>
SELECT ?kind ?statement ?when WHERE {
  ?memory a ?kind ;
    wz:statement ?statement ;
    wz:recordedAt ?when .
} ORDER BY DESC(?when)
```

Run it with `run_sparql` to see everything the team has kept, newest first.

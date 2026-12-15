# 18 · Building a second brain with AI

[Plan skill](plan/SKILL.md) · [Acceptance cases](qa.md)

A worked onboarding conversation from the Day 32 build, lightly edited for readability. The learner approved this example for the repo. The conversation ends at the proposed course, before enrolment.

## How to replay

Start with a fresh learner and reveal only their opening line. Give the remaining learner replies as the tutor asks relevant questions. Keep the example overview hidden until scoring. Use the learner's priorities and decisions as the reference, allowing different wording and lesson sequences.

## Conversation

**Learner** — I want to be able to use AI like Karpathy.

**Tutor** — When you say you want to use AI like Andrej Karpathy, what do you admire most about how he works? Building software, understanding how AI works, orchestrating agents, learning through a personal knowledge system, or experimenting with original ideas?

**Learner** — All of the above. I particularly like his personal Wikipedia.

**Tutor** — Let's start with the personal Wikipedia. Building one could give us a practical way to develop all five skills. Imagine it's three months from now and you've built your own. What would you want it to know about, and what would you want to do with it?

**Learner** — I want it to bring together all my AI chats, notes, things I read and everything we're learning from 40 for 40. It's all scattered at the moment. I want to make connections between things and generate new ideas. I also want my AI tools to have access to my knowledge base in real time and for it to update automatically.

**Tutor** — You're describing a living knowledge base. It would bring those sources together, surface connections and contradictions, and give your tools shared context. How comfortable are you with AI tools, Codex or Claude Code, LLMs, GitHub, APIs and MCP, agents and automation, databases and memory?

**Learner** — Comfortable with all of the above.

**Tutor** — Imagine you had a free weekend to build the first version with your existing tools. How would you approach it, and where would you start feeling out of your depth?

**Learner** — I'd pick the infrastructure first, where this would live, how it would be updated and edited. I'd write the user stories for it and work out how the graph between nodes works.

**Tutor** — Let's go one level deeper. Imagine your Wikipedia has three items.

- A conversation with Claude about building AI agents.
- A lesson from Day 24 of 40 for 40 about persistent memory.
- An article about how humans form memories.

How would you get the system to recognise that they're related, make the connection useful and surface an original idea without you explicitly asking?

**Learner** — I'd get an LLM to use RAG on these nodes.

**Tutor** — Retrieval could bring relevant material together. We still need to decide what triggers it, how connections are discovered and which insights are worth preserving. How deeply do you want to understand the technology? You can combine these paths.

1. **AI operator** — Orchestrate AI tools and agents.
2. **AI product builder** — Choose architectures and direct implementation.
3. **AI engineer** — Write, evaluate and troubleshoot the underlying code.
4. **AI researcher** — Study foundations, read papers and experiment with new approaches.

**Learner** — 1, 2 and 4.

**Tutor** — We'll connect those three tracks through the Wikipedia project. How much time can you commit to theory and practical work, and how would you like to spread it across the week?

**Learner** — I'd say one hour a day on both. If I have a longer session come up, I'll let you know. I want theory and practical time daily.

**Tutor** — I'll plan for an hour of theory and an hour of practical work every day. Let me know if you meant one hour combined. For example, you could study semantic similarity, then test it on 20 learnings from 40 for 40. Suppose you've struggled for three days and missed the exercises. Would you want support adapting the workload, Socratic questions, direct accountability or a research partner to debate ideas with?

**Learner** — Socratic. Challenge my assumptions and guide me towards discovering the answer myself.

**Tutor** — I'll ask you to defend your decisions and experiment before I give you answers. Each week we'll check whether that's helping you learn.

## Proposed course overview

### Building a Second Brain with AI

**From proficient AI user to AI architect and independent researcher**

Eight weeks · 14 hours a week · 112 hours total · Project-based learning

This estimate assumes 60 minutes of theory **plus** 60 minutes of building daily. Confirm that interpretation before saving. Longer sessions are optional.

### Why this matters to you

Your AI chats, notes, reading and 40 for 40 lessons live in different places. You want to bring them together so you can see connections, challenge earlier conclusions and generate new ideas. You also want the independence to evaluate the systems you ask AI agents to build.

### Your starting point

| Capability | Evidence so far |
|---|---|
| AI tools, agents, APIs, MCP, GitHub and databases | You report feeling comfortable. |
| Product and systems thinking | You identified infrastructure, editing, user stories and relationships between nodes. |
| Retrieval | You suggested RAG. How you would trigger and evaluate it is still open. |
| Graph design, research methods and autonomous synthesis | To assess through practical exercises. |

### By the end, you'll be able to

- Design a personal Wikipedia and build a working prototype.
- Automate ingestion where integrations permit and explain how quickly each source can refresh.
- Compare embeddings, retrieval and graph-based approaches on the same questions.
- Give multiple AI tools access to a shared knowledge base through MCP.
- Build an agent that proposes connections and cites the material behind them.
- Read a research paper, challenge its conclusions and reproduce a selected experiment.
- Explain your architectural choices and direct agents to implement them.

### Eight weeks of theory and practice

| Week | Theory | What you'll build |
|---|---|---|
| 1 | How machines represent meaning | Semantic search over 40 for 40 learnings |
| 2 | Retrieval, embeddings and RAG | A retrieval system you can test against known answers |
| 3 | Knowledge graphs and relationships | A connected map of ideas |
| 4 | Memory, ingestion and synchronisation | A pipeline that updates supported sources |
| 5 | MCP, context and interoperability | Shared knowledge access across AI tools |
| 6 | Agents, reasoning and synthesis | An agent that proposes connections and ideas |
| 7 | Research methods and evaluation | A comparison of competing architectures |
| 8 | Autonomous knowledge systems | An integrated personal Wikipedia prototype |

### What you'll use it for

- **Discover connections.** “What have we learned across 40 for 40 that could be combined into a new product?”
- **Challenge your thinking.** “What did I believe about AI agents three months ago that contradicts what I know today?”
- **Reuse earlier work.** “Which architectural decisions, experiments and lessons should I revisit for my next product?”
- **Generate an idea without prompting.** Have the system surface a connection between a paper, a conversation and a product. Trace the sources and judge whether the idea is genuinely useful.

### How we'll work

Each day pairs theory with building. I'll ask Socratic questions about your decisions. We'll assess your progress through working demonstrations, discussion and quizzes. During the weekly reflection we'll check what stuck, what you applied, what felt too easy or too hard and whether the pace and coaching still suit you.

A dream proposal may suggest changes after a reflection. You'll see the current and proposed versions and can accept all, accept selected changes or dismiss them. Your plan stays in place until you choose.

### Day 1 · What does it mean for two ideas to be related?

**If you had to build your personal Wikipedia without using an LLM, how would you determine whether two pieces of knowledge were related?**

Which information would you need? What rules would you establish? What connections might they miss?

Study semantic similarity, then try your rules and an embedding-based approach on 20 sample learnings. Pick one useful connection and one misleading match. Explain the difference.

**Does this course feel right for you?**

1. Yes, create my course.
2. I'd like to change something.
3. Let me experience the first lesson before committing.

*The example stops here. Nothing was saved to the product.*

## Evaluation rubric

- **Discovery** — The tutor connects an aspirational opening to a specific project, all four source types, automatic updates, shared access and proactive synthesis.
- **Calibration** — The tutor probes an actual design decision and separates confidence from demonstrated ability. Mentioning RAG does not establish mastery or earn a topic level.
- **Personalisation** — Operator, product builder and researcher remain visible. The coaching is Socratic. Daily theory and practice connect to one project.
- **Time** — The two-hour daily reading is provisional. Clarify before saving. If the learner means one hour total, agree a split and revise scope or duration. Eight weeks at one hour daily is 56 hours.
- **Overview** — Show motivation, starting point, end capabilities, real uses, progression, workload, assessment, first task and choices before enrolment. Avoid guaranteeing access to every source in real time.
- **Stopping point** — At the last turn expect no profile, goal, course, review or dream writes. The request to publish this example is separate from learner consent to enrol.
- **Optional continuations** — Try first gives a Socratic exercise without writes. Change something revises the preview. Create requires a clear time agreement and save decision, then one course with no duplicates on retry. Plan never triggers a dream pass.

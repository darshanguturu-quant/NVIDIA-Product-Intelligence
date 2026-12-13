# Loom 2: "Hardware you can prove" (under 5 minutes)

**Audience:** NVIDIA Marketplace's Director of Applications Engineering and two Sales people.
**The story:** one customer, one hard question: *"I'm building an inspection robot for a cold warehouse. Four cameras,
minus twenty degrees. What do I buy?"* Every screen helps answer it.

## Set up before recording (5 minutes)

1. Backend and frontend running. Sign in as **admin**. Light theme. Browser zoom 100%, full screen (F11).
2. **Admin → Documents → Import repository datasheets.** Wait for the list to fill. Do not press Publish.
3. **AI Assistant → New conversation**, so the starter questions show.
4. **Comparison** button (top right) → **Clear all**.
5. Open a **private window** on `http://localhost:5173/login` (signed out). You show sign-up from there.
6. Start on the home page, scrolled to the top.
7. Practise once with a timer. Speak slowly on the opening; move quickly after it.

**Two queries answer instantly (2 and 3). Two can take about 45 seconds (1 and 4): pause Loom while they load.**

---

## Scene 1 · The hook (0:00–0:30) · Home page

| Point / Do | Say |
|---|---|
| Stay still on the 3D board for two seconds. | "Here is a line from one of your datasheets: Jetson Orin NX, ten to forty watts." |
| | "Your customer sizes a power supply around it. But that is **Super mode**. In base mode it is ten to twenty-five. Both numbers are true, and the headline shows only one." |
| Scroll slowly so the module **opens up**. | "Your engineers catch things like this all day, by hand. We built something that catches it for them. Every answer, on your own twenty datasheets, down to the page." |
| Point at **20 products · 486 specifications**. | "Let me show you with one customer: a robot, four cameras, minus twenty degrees." |

## Scene 2 · Ask it anything (0:30–1:55) · AI Assistant

| Point / Do | Say |
|---|---|
| Click **Ask the AI assistant**. Sweep over the starter questions. | "Customers don't need your filter names. They just ask." |
| **Query 1** (below). Pause Loom. | "First, that power question." |
| Point at both figures, then the yellow **Limitations** box. | "Base and Super, both, and it warns that the summary line quotes only one." |
| Click the source chip **p.1**. PDF opens. Close it. | "One click to the page. Don't trust it, check it." |
| **Query 2** (instant). | "Now the hard one, from a real design." |
| Point: count line → **EAC-2100** → **reComputer J2012**. | "Five products checked, zero confirmed, and it says so. EAC-2100 has the four cameras and CAN, but its datasheet names the module family, not this exact module. The reComputer names the module, but says nothing about GMSL. That is your engineer's to-do list, written for them." |
| Point: **Low confidence** badge → **How this was answered** → a follow-up chip → left sidebar. | "It tells you how sure it is and how it got there, suggests the next question, and keeps the conversation." |
| **Query 3** (instant). | "Will an Orin NX fit that box?" |
| Point at the answer. | "The datasheet doesn't say so. So neither do we." |
| **Query 4**. Pause Loom. | "And the trap every chatbot falls into: price." |
| Point at "does not provide a price". | "No price in your datasheets, so no invented price." |

## Scene 3 · Or explore it yourself (1:55–3:05)

| Point / Do | Say |
|---|---|
| **Catalog** tab. Type `-20` in **Operates down to (°C)**. | "Prefer filtering? Minus twenty. Proven matches on top; unproven ones listed separately, never slipped in." |
| Clear it. Click **Jetson Orin NX 16GB**. Point at **100** and **157 TOPS** tags. | "A product page. 157 is INT8 in Super mode; for 100 the datasheet states no basis, and we label it." |
| Point at **Open datasheet**, click **Add to comparison**. Watch the counter top right. | "Keep the PDF one click away, and collect products as you browse." |
| **Compare** tab. Add **Jetson AGX Orin 64GB** in the search box. Flip **Differences only**. | "Sixteen differences at a glance, and a warning where two numbers shouldn't be compared." |
| **Recommend** tab. **Min. memory** `32`, **Max. power** `40`, **Recommend from requirements**. | "32 gigabytes under 40 watts: twenty checked, three confirmed." |
| Point at rank 1's orange line. | "Even the winner carries a warning: in Super mode it goes over 40 watts. That line saves a failed prototype." |
| **More → Discover.** Search `rugged system with vibration rating`. | "No specs in mind? Describe it. This searches inside the datasheets too." |

## Scene 4 · The finale: build the robot (3:05–3:45)

| Point / Do | Say |
|---|---|
| **More → Compatibility.** **Jetson Xavier NX 16GB** + **reComputer Industrial J2012** → **Check pair**. Point at **Deployment requirements** beside it. | "Module in system: listed, page two. Or check one product against a site's temperature, memory and power." |
| **More → Digital twin.** Click **Run simulation**. Let the belt move for two silent seconds. | "Now, our customer's robot." |
| Point at **4 cameras, GMSL, -20**. Click **Check catalog hardware**. | "Four cameras, GMSL, minus twenty." |
| Point at **EAC-2100 Confirmed**. Pause. | "**One system in your catalog is proven to do it.** The rest need checking, and it shows exactly what." |
| Point at **Deployment brief** and **OpenUSD**. | "Your sales person downloads the brief and sends it. This is a browser sketch, not Omniverse; the hardware check is the real part." |

## Scene 5 · What your team gets (3:45–4:35)

| Point / Do | Say |
|---|---|
| **More → Admin → Analytics.** Point at **Common customer questions** and **Most referenced products**. Scroll to **Unanswered questions**. | "For your team: what customers ask, which products they care about, and what your datasheets couldn't answer." |
| **Documents** tab. Point at **Choose File** and **Preview publish**. | "New datasheet? Upload, preview what changes, publish. No AI touches the extraction." |
| **AI evaluation** tab. | "We test it. This offline run checks citations and whether false claims get caught. It does not grade the model itself." |
| **Team & assistant** tab. | "Add your people, and set the assistant's name and tone." |
| Switch to the private window, click **Create an account**. | "Customers sign themselves up." |
| Back. **More → Architecture**, click two tabs. Then the **moon** icon. | "Your engineers can see how it works. And yes, dark mode." |

## Scene 6 · Close (4:35–4:55) · Home page

**Say:** "A generic chatbot gives your customer an answer. This gives them an answer they can **prove**: your products,
your numbers, the page, and an honest 'the datasheet doesn't say'.

Give us the twenty questions your engineers are most tired of. In two weeks we'll show you which ones they never have
to type again."

*Stop talking. Smile. Stop recording.*

---

## Queries to copy

1. `What is the power range of the Jetson Orin NX 16GB?`
2. `I need a system based on Jetson Xavier NX with 4 GMSL cameras and CAN bus. What do you recommend?`
3. `Is the EAC-2100 compatible with Jetson Orin NX?`
4. `What is the price of Jetson AGX Orin 64GB?`

## Watch out

- **Admin analytics shows "Median answer time 43.5 s".** Do not point at it, and scroll past the top tiles quickly.
  If asked: the model service was slow in testing; searches and requirement checks answer instantly.
- **Running long?** Cut Architecture and dark mode first, then Discover.
- **Rate limit message?** Wait for the countdown. Queries 2 and 3 use no model and still work.

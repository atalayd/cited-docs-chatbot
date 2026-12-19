/**
 * Made-up content for the local demo workspace. Acme Rocket Co. is fictional;
 * any resemblance to a real company is an accident.
 */

export const DEMO_KB = {
  name: "Acme Rocket Co. handbook",
  description: "Expense policy and new starter guide for a made-up company.",
  welcomeMessage:
    "Hi, I answer questions about Acme Rocket Co.'s expense policy and new starter guide. Every answer shows the passages it came from.",
  systemPrompt:
    "You answer questions for staff at Acme Rocket Co. using only the provided passages. Keep answers short. If the passages do not cover the question, say so plainly.",
  accentColor: "#0f766e",
  starterQuestions: [
    "What is the hotel limit per night?",
    "What happens on my first day?",
    "Can I bring my dog to the office?",
  ],
};

export const DEMO_DOCS: Array<{ title: string; content: string }> = [
  {
    title: "Travel and expense policy",
    content: `This policy covers what Acme Rocket Co. pays back when you travel or spend money for work. It applies to everyone on the payroll, including contractors on a monthly contract.

Hotels. Book through the travel portal when you can. The hotel limit is $180 per night in most cities and $260 per night in New York, London, San Francisco and Tokyo. If the conference hotel costs more, book it anyway and add a one-line note to your claim. Room service, minibar and movies are on you.

Meals. While you are travelling, the daily meal allowance is $65. You do not need receipts for meals under $25. Alcohol is only covered at a client dinner that your manager approved in advance.

Flights and trains. Book economy class for any flight under six hours. Premium economy is fine for flights over six hours. Business class is not covered. Book at least 14 days ahead unless the trip came up at short notice. Take the train for any trip under three hours door to door.

Getting around. Use public transport first. Taxis and ride shares are fine late at night, with heavy luggage, or when you are running late for a customer. Mileage in your own car is paid at 60 cents a mile.

Submitting receipts and claims. Take a photo of every receipt over $25 and submit it in the Expenses app within 30 days of the trip. Your manager approves the claim, then finance pays it with your next salary. Claims older than 90 days are not paid.

What we do not pay for. Fines, parking tickets, upgrades you chose, gym passes, lost luggage you could have claimed from the airline, and anything bought for personal use.`,
  },
  {
    title: "New starter guide",
    content: `Welcome to Acme Rocket Co. This guide covers your first two weeks.

Before your first day. Your manager sends a calendar invite for 9:30 on your first morning. IT ships your laptop to your home address three days before you start. If the laptop has not arrived by the Friday before, contact the IT help desk.

Your first day. Your first day starts at 9:30 with coffee and a tour of the launch pad (the office, not an actual launch pad). At 10:30 IT sets up your laptop, your email and your single sign-on account. You have lunch with your team at noon, paid for by the company. In the afternoon you meet your onboarding buddy, who answers the questions you feel silly asking your manager.

Your first week. Finish the security training and the code of conduct course in the Learning app by Friday. Book 30 minutes with someone from each team you will work with. Read the team handbook and write down three things that confused you. Your manager wants to hear them.

Equipment. Every new starter gets a laptop, a monitor, a keyboard and a headset. Ask the IT help desk for anything else. You can spend up to $300 on home office furniture in your first three months, claimed through the Expenses app.

Holiday and time off. Full-time staff get 25 days of paid holiday a year plus public holidays. Book holiday in the HR portal at least two weeks ahead for anything longer than three days. Sick days do not come out of your holiday.

Who to ask. Ask the IT help desk about laptop or access problems. Ask the people team about pay and benefits. Ask your onboarding buddy about anything else.`,
  },
];

/**
 * Past questions replayed through the real retrieval path when the demo
 * workspace is seeded, so the Conversations and Analytics tabs have
 * something to show on first open. `daysAgo` spreads them over two weeks.
 */
export const DEMO_HISTORY: Array<{
  question: string;
  daysAgo: number;
  feedback?: "up" | "down";
}> = [
  { question: "How long do I have to submit receipts?", daysAgo: 12, feedback: "up" },
  { question: "What is the wifi password?", daysAgo: 11 },
  { question: "How many holiday days do I get?", daysAgo: 9, feedback: "up" },
  { question: "Is business class ok for a long flight?", daysAgo: 7 },
  { question: "Who do I ask about my laptop?", daysAgo: 5, feedback: "up" },
  { question: "Is there a parental leave policy?", daysAgo: 4 },
  { question: "Can I take a taxi to the airport?", daysAgo: 2, feedback: "down" },
  { question: "What is the daily meal allowance?", daysAgo: 1 },
];

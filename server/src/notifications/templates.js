// All message wording lives here. Keep text plain ASCII.
// (India: SMS wording usually has to match a template registered with your SMS provider,
//  so register these texts, or edit them here to match your registered templates.)

const waitText = (c) => (c.estimatedWaitMin !== null && c.estimatedWaitMin !== undefined ? `about ${c.estimatedWaitMin} min` : null);

function emailBody(c, introLines, extraLines = []) {
  const lines = [`Hello ${c.citizenName},`, '', ...introLines, '',
    `Token: ${c.tokenNumber}`,
    `Service: ${c.serviceName}`,
    `Office: ${c.officeName}`,
    `Date: ${c.date}`,
    ...extraLines];
  if (c.link) lines.push(`Track live: ${c.link}`);
  return lines.join('\n');
}

module.exports = {
  booked: (c) => ({
    subject: `Token ${c.tokenNumber} booked - ${c.serviceName}`,
    sms: `Token ${c.tokenNumber} booked: ${c.serviceName}, ${c.officeName}, ${c.date}.`
      + (c.position ? ` Position ${c.position}` + (waitText(c) ? `, est. wait ${waitText(c)}.` : '.') : '')
      + (c.link ? ` Track: ${c.link}` : ''),
    email: emailBody(c, ['Your token has been booked.'], [
      ...(c.position ? [`Position in queue: ${c.position}`] : []),
      ...(waitText(c) ? [`Estimated wait: ${waitText(c)}`] : []),
      '',
      'Please arrive shortly before your turn and quote this token number at the counter.',
    ]),
  }),

  approaching: (c) => ({
    subject: `Your turn is near - token ${c.tokenNumber}`,
    sms: `Token ${c.tokenNumber}: your turn is near (${c.position <= 1 ? 'you are next' : `${c.position - 1} ahead of you`}). Please reach ${c.officeName} now.`,
    email: emailBody(c, [c.position <= 1 ? 'You are next in line.' : `Your turn is near: ${c.position - 1} people are ahead of you.`, 'Please reach the office now.']),
  }),

  called: (c) => ({
    subject: `Token ${c.tokenNumber} - please proceed to the counter`,
    sms: `Token ${c.tokenNumber}: please proceed to Counter ${c.counterNumber} now.`,
    email: emailBody(c, [`It is your turn. Please proceed to Counter ${c.counterNumber} now.`]),
  }),

  delay: (c) => ({
    subject: `Delay for token ${c.tokenNumber}`,
    sms: `Token ${c.tokenNumber}: service is briefly paused, so expect a delay. We will update you when it moves again.`,
    email: emailBody(c, ['Service at this counter is briefly paused, so you may wait longer than expected.', 'Your token is still valid and your place in the queue is unchanged.']),
  }),

  cancelled: (c) => ({
    subject: `Token ${c.tokenNumber} cancelled`,
    sms: `Token ${c.tokenNumber} for ${c.serviceName} on ${c.date} has been cancelled.`,
    email: emailBody(c, ['Your token has been cancelled.']),
  }),

  rescheduled: (c) => ({
    subject: `Token rescheduled - new token ${c.tokenNumber}`,
    sms: `Token rescheduled: new token ${c.tokenNumber} for ${c.serviceName} on ${c.date}.` + (c.link ? ` Track: ${c.link}` : ''),
    email: emailBody(c, ['Your token has been moved to a new date and given a new number.']),
  }),

  skipped: (c) => ({
    subject: `Token ${c.tokenNumber} skipped`,
    sms: `Token ${c.tokenNumber} was skipped because you were not present when called. Please book a new token if you still need service.`,
    email: emailBody(c, ['Your token was skipped because you were not present when it was called.', 'If you still need this service, please book a new token.']),
  }),
};

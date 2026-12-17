const express = require('express');
const { Office, Service, Counter, Token } = require('../../models');
const asyncHandler = require('../../utils/asyncHandler');
const httpError = require('../../utils/httpError');
const { assertDateString } = require('../../utils/validate');
const { todayInTz, addDays } = require('../../utils/date');
const { buildReport, buildCsv } = require('../../services/reportService');

const router = express.Router();
const MAX_DAYS = 90;

// Reads ?from=&to= (defaults to the last 7 days) and loads the matching tokens.
async function loadData(req) {
  const officeId = req.user.office;
  const office = await Office.findById(officeId);
  if (!office) throw httpError(404, 'Office not found');

  const to = req.query.to !== undefined ? assertDateString(req.query.to, 'to') : todayInTz(office.timezone);
  const from = req.query.from !== undefined ? assertDateString(req.query.from, 'from') : addDays(to, -6);
  if (from > to) throw httpError(400, 'from must not be after to');
  const days = Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000) + 1;
  if (days > MAX_DAYS) throw httpError(400, `Choose a range of ${MAX_DAYS} days or fewer`);

  const [tokens, services, counters] = await Promise.all([
    Token.find({ office: officeId, date: { $gte: from, $lte: to } })
      .select('date tokenNumber status priority service counter bookedAt calledAt completedAt rating').lean(),
    Service.find({ office: officeId }).select('name startTime').lean(),
    Counter.find({ office: officeId }).select('number label').lean(),
  ]);
  return { office, from, to, tokens, services, counters };
}

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const d = await loadData(req);
    res.json(buildReport({
      tokens: d.tokens, services: d.services, counters: d.counters, timeZone: d.office.timezone,
      from: d.from, to: d.to, baselineWaitMin: d.office.baselineWaitMin, uptimeSeconds: process.uptime(),
    }));
  })
);

router.get(
  '/export.csv',
  asyncHandler(async (req, res) => {
    const d = await loadData(req);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="queue-report-${d.from}-to-${d.to}.csv"`,
    });
    res.send(buildCsv({ tokens: d.tokens, services: d.services, counters: d.counters, timeZone: d.office.timezone }));
  })
);

module.exports = router;

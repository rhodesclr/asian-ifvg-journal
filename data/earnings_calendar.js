(function (root) {
  const cal = {
    "updatedAt": "2026-12-24T21:15:42.394Z",
    "source": "api.nasdaq.com",
    "events": [
      {
        "sym": "TSLA",
        "startDk": 20270127,
        "endDk": 20270127,
        "timing": "AMC",
        "timingConfirmed": false,
        "estimatedWindow": false,
        "rawTime": "time-not-supplied",
        "source": "api.nasdaq.com",
        "note": "Nasdaq time-not-supplied: guarded T-1 evening until time confirmed"
      },
      {
        "sym": "INTC",
        "startDk": 20270128,
        "endDk": 20270128,
        "timing": "AMC",
        "timingConfirmed": false,
        "estimatedWindow": false,
        "rawTime": "time-not-supplied",
        "source": "api.nasdaq.com",
        "note": "Nasdaq time-not-supplied: guarded T-1 evening until time confirmed"
      },
      {
        "sym": "GOOGL",
        "startDk": 20270203,
        "endDk": 20270203,
        "timing": "AMC",
        "timingConfirmed": false,
        "estimatedWindow": false,
        "rawTime": "time-not-supplied",
        "source": "api.nasdaq.com",
        "note": "Nasdaq time-not-supplied: guarded T-1 evening until time confirmed"
      },
      {
        "sym": "NBIS",
        "startDk": 20270211,
        "endDk": 20270211,
        "timing": "BMO",
        "timingConfirmed": false,
        "estimatedWindow": false,
        "rawTime": "time-not-supplied",
        "source": "api.nasdaq.com",
        "note": "Nasdaq time-not-supplied: guarded T-1 evening until time confirmed"
      },
      {
        "sym": "NVDA",
        "startDk": 20270224,
        "endDk": 20270226,
        "timing": "AMC",
        "timingConfirmed": false,
        "estimatedWindow": true,
        "source": "estimated_q1_2027",
        "note": "Estimated late-Feb Q4 window until Nasdaq publishes exact date"
      },
      {
        "sym": "CRWV",
        "startDk": 20270225,
        "endDk": 20270304,
        "timing": "AMC",
        "timingConfirmed": false,
        "estimatedWindow": true,
        "source": "estimated_q1_2027",
        "note": "Estimated late-Feb/early-Mar Q4 window until Nasdaq publishes exact date"
      },
      {
        "sym": "MU",
        "startDk": 20270317,
        "endDk": 20270324,
        "timing": "AMC",
        "timingConfirmed": false,
        "estimatedWindow": true,
        "source": "estimated_q1_2027",
        "note": "Estimated mid-Mar Q2 window until Nasdaq publishes exact date"
      }
    ]
  };
  if (root && typeof root === "object") {
    root.STOCK_EARNINGS_CALENDAR = cal;
  }
  if (typeof module === "object" && module.exports) {
    module.exports = cal;
  }
})(typeof window !== "undefined" ? window : globalThis);

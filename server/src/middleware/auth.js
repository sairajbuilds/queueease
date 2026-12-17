const User = require('../models/User');
const { verifyToken } = require('../utils/jwt');

// Verify the Bearer token and load the current user.
async function authenticate(req, res, next) {
  try {
    const [scheme, token] = (req.headers.authorization || '').split(' ');

    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({
        error: 'Authentication required'
      });
    }

    let payload;

    try {
      payload = verifyToken(token);
    } catch (error) {
      return res.status(401).json({
        error: 'Invalid or expired token'
      });
    }

    const user = await User.findById(payload.sub);

    if (!user || !user.isActive) {
      return res.status(401).json({
        error: 'Account not found or disabled'
      });
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

// Restrict routes to specified roles.
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required'
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'You do not have permission to perform this action'
      });
    }

    next();
  };
}

module.exports = { authenticate, authorize };
function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = err.status;
  let message = err.message;

  if (!status) {
    if (err.name === 'ValidationError') {
      status = 400;
    } else if (err.name === 'CastError') {
      status = 400;
      message = `Invalid value for ${err.path}`;
    } else if (err.code === 11000) {
      status = 409;
      message = 'A record with the same unique value already exists (e.g. email, name, prefix or number)';
    } else {
      status = 500;
    }
  }

  if (status === 500) {
    console.error(err);
    message = 'Internal server error';
  }
  res.status(status).json({ error: message });
}

module.exports = { notFound, errorHandler };

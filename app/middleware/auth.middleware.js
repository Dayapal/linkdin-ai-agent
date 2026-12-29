const jwt = require('jsonwebtoken');

const auth = (req, res, next) => {
  try {
    // Check for authorization header
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Access denied. No token provided.' });
    }
    
    const token = authHeader.split(' ')[1]; // Get token after "Bearer "
    
    // Verify token
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'default_jwt_secret_key');
    
    // Attach user to request object
    req.user = payload;
    next();
  } catch (error) {
    res.status(400).json({ message: 'Invalid or expired token.' });
  }
};

module.exports = auth;
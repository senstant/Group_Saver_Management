const mongoose = require('mongoose');
const { Group } = require('../models');

/**
 * Verifies user membership in the target group and enforces Role-Based Access Control.
 * Allowed roles: 'ADMIN', 'CO_ADMIN', 'MEMBER'
 */
const requireGroupRole = (...allowedRoles) => {
  return async (req, res, next) => {
    try {
      const groupId = req.params.groupId || req.body.groupId || req.query.groupId;
      if (!groupId || !mongoose.Types.ObjectId.isValid(groupId)) {
        return res.status(400).json({
          success: false,
          message: 'Valid groupId is required.',
        });
      }

      const group = await Group.findById(groupId);
      if (!group) {
        return res.status(404).json({
          success: false,
          message: 'Group not found.',
        });
      }

      const member = group.members.find(
        (m) => m.userId.toString() === req.user._id.toString() && m.status === 'ACTIVE'
      );

      if (!member) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. You are not an active member of this group.',
        });
      }

      if (allowedRoles.length > 0 && !allowedRoles.includes(member.role)) {
        return res.status(403).json({
          success: false,
          message: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
        });
      }

      req.group = group;
      req.member = member;
      next();
    } catch (error) {
      next(error);
    }
  };
};

module.exports = { requireGroupRole };

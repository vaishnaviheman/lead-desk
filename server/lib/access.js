
export function leadScope(user) {
  // Admin can see every lead.
  if (user.role === 'admin') {
    return { where: '1 = 1', params: [] };
  }

  // Manager can see only leads in their own team.
  if (user.role === 'manager') {
    return {
      where: 'leads.team = ?',
      params: [user.team],
    };
  }

  // Member can see assigned or unassigned leads in their team.
  return {
    where: 'leads.team = ? AND (leads.owner_id = ? OR leads.owner_id IS NULL)',
    params: [user.team, user.id],
  };
}

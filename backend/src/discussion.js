export function mapUser(row) {
  return { id: row.user_id, username: row.username, avatarUrl: row.avatar_url,
    signature: row.signature, role: row.role };
}

export function buildTree(rows, mapFields) {
  const byId = new Map(rows.map(row => [row.id, {
    id: row.id, content: row.content, createdAt: row.created_at,
    user: mapUser(row), ...mapFields(row), children: []
  }]));
  const roots = [];
  for (const node of byId.values()) {
    const parent = byId.get(node.parentId);
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

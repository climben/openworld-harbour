// The road graph and the routes over it.
//
// Saltmere's roads are a graph: named nodes joined by roads. A route from any point to any
// other is found by Dijkstra over that graph, then joined to the two ends by straight lines,
// so the ribbon the player follows is always a road somebody built.

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Build the adjacency list of the road network once. */
export function buildGraph(nodes, edges) {
  const ids = Object.keys(nodes);
  const adjacency = new Map();
  for (const id of ids) adjacency.set(id, []);
  for (const [from, to] of edges) {
    if (!adjacency.has(from) || !adjacency.has(to)) continue;
    const cost = distance(nodes[from], nodes[to]);
    adjacency.get(from).push({ id: to, cost });
    adjacency.get(to).push({ id: from, cost });
  }
  return { adjacency, nodes };
}

/** The node nearest to a world point, searched by squared distance. */
export function nearestNode(graph, x, y) {
  let bestId = null;
  let best = Infinity;
  for (const [id, point] of Object.entries(graph.nodes)) {
    const dx = point[0] - x;
    const dy = point[1] - y;
    const d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      bestId = id;
    }
  }
  return bestId;
}

/** Dijkstra: the shortest road route between two nodes, as a list of node ids. */
export function shortestPath(graph, fromId, toId) {
  if (fromId === toId) return [fromId];
  const costs = new Map();
  const previous = new Map();
  const visited = new Set();
  for (const id of graph.adjacency.keys()) costs.set(id, Infinity);
  if (!costs.has(fromId) || !costs.has(toId)) return [];
  costs.set(fromId, 0);
  while (true) {
    let current = null;
    let best = Infinity;
    for (const [id, cost] of costs) {
      if (!visited.has(id) && cost < best) {
        best = cost;
        current = id;
      }
    }
    if (current === null) break;
    if (current === toId) break;
    visited.add(current);
    for (const edge of graph.adjacency.get(current)) {
      const next = best + edge.cost;
      if (next < costs.get(edge.id)) {
        costs.set(edge.id, next);
        previous.set(edge.id, current);
      }
    }
  }
  if (!previous.has(toId) && fromId !== toId) return [];
  const path = [toId];
  let step = toId;
  while (step !== fromId) {
    step = previous.get(step);
    if (step === undefined) return [];
    path.push(step);
  }
  path.reverse();
  return path;
}

/** The route over the roads from a world point to a world point, as a polyline. */
export function routeBetween(graph, from, to) {
  const fromId = nearestNode(graph, from.x, from.y);
  const toId = nearestNode(graph, to.x, to.y);
  const ids = shortestPath(graph, fromId, toId);
  const points = [{ x: from.x, y: from.y }];
  for (const id of ids) {
    const node = graph.nodes[id];
    points.push({ x: node[0], y: node[1] });
  }
  points.push({ x: to.x, y: to.y });
  // Drop a point that sits on the line between its neighbours: straighter ribbons read better.
  const clean = [points[0]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = clean[clean.length - 1];
    const b = points[i];
    const c = points[i + 1];
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(cross) > 260) clean.push(b);
  }
  clean.push(points[points.length - 1]);
  return clean;
}

/** The length of a polyline in metres. */
export function polylineLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

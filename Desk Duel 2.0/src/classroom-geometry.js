(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.DESK_CLASSROOM_GEOMETRY = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function screenToWorld(x, y, transform) {
    return {
      x: (transform.centerY - y) / transform.scaleY,
      y: (x - transform.centerX) / transform.scaleX
    };
  }

  function tableWorldPolygon(table, transform) {
    return table.surface.map(([u, v]) =>
      screenToWorld(table.x + u * table.width, table.y + v * table.height, transform));
  }

  function pointOnSegment(point, a, b, epsilon = 1e-8) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const cross = (point.x - a.x) * dy - (point.y - a.y) * dx;
    if (Math.abs(cross) > epsilon) return false;
    const dot = (point.x - a.x) * dx + (point.y - a.y) * dy;
    return dot >= -epsilon && dot <= dx * dx + dy * dy + epsilon;
  }

  function pointInPolygon(point, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[j], b = polygon[i];
      if (pointOnSegment(point, a, b)) return true;
      const crosses = (a.y > point.y) !== (b.y > point.y) &&
        point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x;
      if (crosses) inside = !inside;
    }
    return inside;
  }

  function rayDistanceToPolygon(origin, direction, polygon) {
    let nearest = Infinity;
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      const edge = { x: b.x - a.x, y: b.y - a.y };
      const relative = { x: a.x - origin.x, y: a.y - origin.y };
      const denominator = direction.x * edge.y - direction.y * edge.x;
      if (Math.abs(denominator) < 1e-10) continue;
      const distance = (relative.x * edge.y - relative.y * edge.x) / denominator;
      const edgeAmount = (relative.x * direction.y - relative.y * direction.x) / denominator;
      if (distance >= -1e-8 && edgeAmount >= -1e-8 && edgeAmount <= 1 + 1e-8) {
        nearest = Math.min(nearest, Math.max(0, distance));
      }
    }
    return nearest;
  }

  function clientToWorld(clientX, clientY, rect, viewport, transform, rotatedPortrait = false) {
    let x, y;
    if (rotatedPortrait) {
      x = (clientY - rect.top) * viewport.width / rect.height;
      y = (rect.width - (clientX - rect.left)) * viewport.height / rect.width;
    } else {
      x = (clientX - rect.left) * viewport.width / rect.width;
      y = (clientY - rect.top) * viewport.height / rect.height;
    }
    return screenToWorld(x, y, transform);
  }

  function tablePointFromUV(u,v,polygon) {
    const top={x:polygon[0].x+(polygon[1].x-polygon[0].x)*u,y:polygon[0].y+(polygon[1].y-polygon[0].y)*u};
    const bottom={x:polygon[3].x+(polygon[2].x-polygon[3].x)*u,y:polygon[3].y+(polygon[2].y-polygon[3].y)*u};
    return{x:top.x+(bottom.x-top.x)*v,y:top.y+(bottom.y-top.y)*v};
  }

  function obstacleUVPolygon(obstacle) {
    const hw=obstacle.width/2,hd=obstacle.depth/2,cut=Math.min(hw,hd)*(obstacle.cornerCut||0);
    const local=cut>0?[
      [-hw+cut,-hd],[hw-cut,-hd],[hw,-hd+cut],[hw,hd-cut],
      [hw-cut,hd],[-hw+cut,hd],[-hw,hd-cut],[-hw,-hd+cut]
    ]:[[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]];
    const angle=(obstacle.rotation||0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    return local.map(([du,dv])=>({u:obstacle.u+du*c-dv*s,v:obstacle.v+du*s+dv*c}));
  }

  function obstacleWorldPolygon(obstacle,polygon) {
    return obstacleUVPolygon(obstacle).map(point=>tablePointFromUV(point.u,point.v,polygon));
  }

  function closestPointsOnSegments(a0,a1,b0,b1) {
    const u={x:a1.x-a0.x,y:a1.y-a0.y},v={x:b1.x-b0.x,y:b1.y-b0.y},w={x:a0.x-b0.x,y:a0.y-b0.y};
    const aa=u.x*u.x+u.y*u.y,bb=u.x*v.x+u.y*v.y,cc=v.x*v.x+v.y*v.y;
    const dd=u.x*w.x+u.y*w.y,ee=v.x*w.x+v.y*w.y;
    let s=0,t=0;
    if(aa<1e-12&&cc<1e-12){s=0;t=0;}
    else if(aa<1e-12){s=0;t=Math.max(0,Math.min(1,ee/cc));}
    else if(cc<1e-12){t=0;s=Math.max(0,Math.min(1,-dd/aa));}
    else{
      const denominator=aa*cc-bb*bb;
      s=denominator>1e-12?Math.max(0,Math.min(1,(bb*ee-cc*dd)/denominator)):0;
      t=(bb*s+ee)/cc;
      if(t<0){t=0;s=Math.max(0,Math.min(1,-dd/aa));}
      else if(t>1){t=1;s=Math.max(0,Math.min(1,(bb-dd)/aa));}
    }
    const first={x:a0.x+u.x*s,y:a0.y+u.y*s},second={x:b0.x+v.x*t,y:b0.y+v.y*t};
    return{first,second,distance:Math.hypot(first.x-second.x,first.y-second.y)};
  }

  function closestSegmentPolygon(a,b,polygon) {
    if(!polygon.length)return{first:a,second:a,distance:Infinity};
    if(pointInPolygon(a,polygon))return{first:a,second:a,distance:0};
    if(pointInPolygon(b,polygon))return{first:b,second:b,distance:0};
    let nearest={first:a,second:polygon[0],distance:Infinity};
    for(let i=0;i<polygon.length;i++){
      const candidate=closestPointsOnSegments(a,b,polygon[i],polygon[(i+1)%polygon.length]);
      if(candidate.distance<nearest.distance)nearest=candidate;
    }
    return nearest;
  }

  function pointPolygonBoundaryDistance(point,polygon) {
    let nearest=Infinity;
    for(let i=0;i<polygon.length;i++)nearest=Math.min(nearest,closestPointsOnSegments(point,point,polygon[i],polygon[(i+1)%polygon.length]).distance);
    return nearest;
  }

  return {
    screenToWorld,tableWorldPolygon,pointInPolygon,rayDistanceToPolygon,clientToWorld,
    tablePointFromUV,obstacleUVPolygon,obstacleWorldPolygon,
    closestPointsOnSegments,closestSegmentPolygon,pointPolygonBoundaryDistance
  };
});
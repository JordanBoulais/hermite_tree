
class Node {
	constructor(parentNode) {
		this.parentNode = parentNode; //Noeud parent
		this.childNode = []; //Noeud enfants

		this.p0 = null; //Position de depart de la branche
		this.p1 = null; //Position finale de la branche

		this.a0 = null; //Rayon de la branche a p0
		this.a1 = null; //Rayon de la branche a p1

		this.sections = null; //Liste contenant une liste de points representant les segments circulaires du cylindre generalise
	}
}

TP3.Geometry = {

	simplifySkeleton: function (rootNode, rotationThreshold = 0.0001) {

		var stack = [rootNode];

		for (let i = 0; i < stack.length; i++){

			var currentNode = stack.at(i);

			// evaluating parent angle
			var v1 = new THREE.Vector3(currentNode.p1.x, currentNode.p1.y, currentNode.p1.z);
			var v2 = new THREE.Vector3(currentNode.p0.x, currentNode.p0.y, currentNode.p0.z);
			var current_angle = v1.angleTo(v2);

			// Looping trough childs
			for (let child_index = 0; child_index < currentNode.childNode.length; child_index++){

				var child =  currentNode.childNode.at(child_index);

				// evaluating child angle
				var v1_c = new THREE.Vector3(child.p1.x, child.p1.y, child.p1.z);
				var v2_c = new THREE.Vector3(child.p0.x, child.p0.y, child.p0.z);
				var child_angle = v1_c.angleTo(v2_c);

				// Retire les noeuds un seul enfant et rot angle + petite que rotationThreshold comparee a son parent
				if (currentNode.childNode.length === 1 && (Math.abs(child_angle) - Math.abs(current_angle)) <= rotationThreshold){

					currentNode.childNode = [];
					for(let grand_child_index = 0; grand_child_index < child.childNode.length; grand_child_index++){
						var grand_child = child.childNode.at(grand_child_index);
						grand_child.parentNode = currentNode;
						currentNode.childNode.push(grand_child);
					}
					currentNode.p1 = child.p1;
					currentNode.a1 = child.a1;

					stack.push(currentNode);
				}
				// Else we evaluate child
				else{
					stack.push(child);
				}
			}
		}

	},

	generateSegmentsHermite: function (rootNode, lengthDivisions = 4, radialDivisions = 8) {

		let stack = [rootNode];

		// Pour chaque branches...
		while (stack.length > 0) {
			var currentNode = stack.pop();
			currentNode.sections = [];

			// liste de sections du cylindre de taille lengthDivisions
			for (let lengthDivision = 0; lengthDivision < lengthDivisions+2; lengthDivision++){

				var section = [];

				// "t" = [0, ... lengthDivision / (lengthDivisions) ... ,1]
				var t ;
				if (lengthDivision === 0){
					t = 0;
				} else if (! (lengthDivision === lengthDivisions+1) ){
					t = lengthDivision / (lengthDivisions+1);
				} else{
					t = 1;
				}

				var v0;
				if (currentNode.parentNode === null) {
					v0 = new THREE.Vector3(0,0,0);
				} else {
					v0 = new THREE.Vector3(currentNode.parentNode.p1.x - currentNode.parentNode.p0.x,
												currentNode.parentNode.p1.y - currentNode.parentNode.p0.y,
												currentNode.parentNode.p1.z - currentNode.parentNode.p0.z)
				}

				var v1 = new THREE.Vector3(currentNode.p1.x - currentNode.p0.x,
												currentNode.p1.y - currentNode.p0.y,
												currentNode.p1.z - currentNode.p0.z)

				// Courbe Hermite selon "t"
				const [p, dp] = this.hermite(currentNode.p0, currentNode.p1,
					v0, v1, t);

				const [pp, dpp] = this.hermite(currentNode.p0, currentNode.p1,
					v0, v1, t+0.01);

				var up_vector = new THREE.Vector3(0,1,0);
				var diff_vector = new THREE.Vector3(pp.x - p.x,  pp.y - p.y,   pp.z - p.z).normalize();

				// Radius du cercle
				// ponderer selon 't'
				var radius = currentNode.a0 * (1-t) + currentNode.a1 * t;

				// liste de points de taille radialDivisions qui forment un cercle
				for (let radialDivision = 0; radialDivision < radialDivisions; radialDivision++) {

					// Position sur le cercle [0, 1]
					var rt = radialDivision / radialDivisions;
					var x = radius * Math.cos(Math.PI * 2 * rt);
					var z =  radius * Math.sin(Math.PI * 2 * rt);
					var point = new THREE.Vector3(x, 0, z);

					// --- orientation de chaque tranche ici ---
					// calculez la matrice de rotation entre vt et vt+dt
					var  [axis, quater_angle] = this.findRotation(up_vector, diff_vector);
					var quaternion = new THREE.Quaternion().setFromAxisAngle(axis, quater_angle);
					var R = new THREE.Matrix4().makeRotationFromQuaternion(quaternion);

					var point4 = new THREE.Vector4(point.x, point.y, point.z, 1);
					point4.applyMatrix4(R);

					point = new THREE.Vector3(point4.x, point4.y, point4.z);

					// deplacer selon le point ici
					point.x += p.x;
					point.y += p.y;
					point.z += p.z;

					section.push(point);
				}
				// Ajout des sections (cercles de la branche)
				currentNode.sections.push(section);
			}

			// Add child to evaluate
			for (let child_index = 0; child_index < currentNode.childNode.length; child_index++){
			stack.push(currentNode.childNode.at(child_index));
			}
		}
	},

	hermite: function (h0, h1, v0, v1, t) {

		// Nous avons implementer la courbe de Hermite de facon parametrique,

		// Contraintes de points
		// Equivalent de faire T * MH
		const P1 = 2 * t**3 - 3 * t**2 + 1;
		const P4 = -2 * t**3 + 3 * t**2;
		const R1 = t**3 - 2 * t**2 + t;
		const R4 = t**3 - t**2;

		// Contraintes de derives
		// Equivalent de faire T' * MH
		const P1_d = 6 * t**2 - 6 * t;
		const P4_d = -6 * t **2 + 6*t;
		const R1_d = 3 * t**2 - 4 * t + 1;
		const R4_d = 3 * t**2 - 2 * t;


		// [ x(t) y(t) z(t)]
		const p = new THREE.Vector3(P1 * h0.x + P4 * h1.x + R1 * v0.x + R4 * v1.x,
											P1 * h0.y + P4 * h1.y + R1 * v0.y + R4 * v1.y,
											P1 * h0.z + P4 * h1.z + R1 * v0.z + R4 * v1.z);
		// [ x'(t) y'(t) z'(t)]
		const dp = new THREE.Vector3(	P1_d * h0.x + P4_d * h1.x + R1_d * v0.x + R4_d * v1.x,
												P1_d * h0.y + P4_d * h1.y + R1_d * v0.y + R4_d * v1.y,
												P1_d * h0.y + P4_d * h1.z + R1_d * v0.z + R4_d * v1.z);

		dp.normalize();

		return [p, dp]
	},


	// Trouver l'axe et l'angle de rotation entre deux vecteurs
	findRotation: function (a, b) {
		const axis = new THREE.Vector3().crossVectors(a, b).normalize();
		var c = a.dot(b) / (a.length() * b.length());

		if (c < -1) {
			c = -1;
		} else if (c > 1) {
			c = 1;
		}

		const angle = Math.acos(c);

		return [axis, angle];
	},

	// Projeter un vecter a sur b
	project: function (a, b) {
		return b.clone().multiplyScalar(a.dot(b) / (b.lengthSq()));
	},

	// Trouver le vecteur moyen d'une liste de vecteurs
	meanPoint: function (points) {
		var mp = new THREE.Vector3();

		for (var i = 0; i < points.length; i++) {
			mp.add(points[i]);
		}

		return mp.divideScalar(points.length);
	},
};
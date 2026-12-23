const appleMass = 0.075;

TP3.Physics = {
	initTree: function (rootNode) {

		this.computeTreeMass(rootNode);

		var stack = [];
		stack.push(rootNode);

		while (stack.length > 0) {
			var currentNode = stack.pop();
			for (var i = 0; i < currentNode.childNode.length; i++) {
				stack.push(currentNode.childNode[i]);
			}

			currentNode.vel = new THREE.Vector3();
			currentNode.strength = currentNode.a0;
		}
	},

	computeTreeMass: function (node) {
		var mass = 0;

		for (var i = 0; i < node.childNode.length; i++) {
			mass += this.computeTreeMass(node.childNode[i]);
		}
		mass += node.a1;
		if (node.appleIndices !== null) {
			mass += appleMass;
		}
		node.mass = mass;

		return mass;
	},

	applyForces: function (node, dt, time) {

		// vecteur direction de la branche entre p0 et p1
		var vecteur_branche = new THREE.Vector3(node.p1.x - node.p0.x, node.p1.y - node.p0.y, node.p1.z - node.p0.z); 
		
		// Sauvegarde du vecteur initial de la branche si non défini (nécessaire pour la restitution)
		if (!('original_vecteur_branche' in node)){
			node.original_vecteur_branche = new THREE.Vector3(vecteur_branche.x, vecteur_branche.y, vecteur_branche.z);
		}

		// ------ Propagation de la matrice de transformation du parent aux enfants --------
		if (node.parentNode !== null){

			// Application de la matrice apres transformations physiques du parent
			vecteur_branche.applyMatrix4(node.parentNode.physics_matrix);

			// On attache p0 à la position de p1 du parent, 
			node.prephysic_p0 = node.p0;
			node.p0 = node.parentNode.p1;

			// update p1 en ajoutant le vecteur transformé à p0
			node.p1 = new THREE.Vector3(node.p0.x, node.p0.y, node.p0.z).add(vecteur_branche);
		} else {
			// copie pour utiliser lors de animation hermite
			node.prephysic_p0 = node.p0;
		}

		// (u et v) données sur les forces pour le vent
		var u = Math.sin(1 * time) * 4;
		u += Math.sin(2.5 * time) * 2;
		u += Math.sin(5 * time) * 0.4;

		var v = Math.cos(1 * time + 56485) * 4;
		v += Math.cos(2.5 * time + 56485) * 2;
		v += Math.cos(5 * time + 56485) * 0.4;

		// Ajouter le vent
		node.vel.add(new THREE.Vector3(u / Math.sqrt(node.mass), 0, v / Math.sqrt(node.mass)).multiplyScalar(dt));
		// Ajouter la gravite
		node.vel.add(new THREE.Vector3(0, -node.mass, 0).multiplyScalar(dt));

		// ------------- Projection du mouvement ----------------
		var nouveau_p1 = new THREE.Vector3(node.p1.x, node.p1.y, node.p1.z).add(node.vel.clone().multiplyScalar(dt));
		var vecteur_prephysic = new THREE.Vector3(vecteur_branche.x, vecteur_branche.y, vecteur_branche.z).normalize();
		var vecteur_postphysic = new THREE.Vector3(nouveau_p1.x - node.p0.x, nouveau_p1.y - node.p0.y, nouveau_p1.z - node.p0.z).normalize();

		// Calcul et application de la rotation nécessaire pour conserver la longueur
		var [axis, angle] = TP3.Geometry.findRotation(vecteur_prephysic, vecteur_postphysic);
		var quaternion = new THREE.Quaternion().setFromAxisAngle(axis, angle);  
		var rotation_matrix = new THREE.Matrix4().makeRotationFromQuaternion(quaternion);
		node.physics_matrix = rotation_matrix;
		vecteur_branche.applyMatrix4(rotation_matrix);

		// Update des points du node, de sa velosite et conservation de sa matrice des transformations
		temp_p1 = node.p0.clone().add(vecteur_branche); 
		node.vel = temp_p1.clone().sub(node.p1); // vraie velocite
		node.p1 = temp_p1;
		node.physics_matrix = rotation_matrix;

		// ------------- force de restitution -------------------
		// NOTE IMPORTANTE : 
		// Pour cette section, nous avons décidé de faire une petite modification par raport à
		// la spécification. Le calcul proposé pouvait entraîner des déformations de l'objet dans 
		// les cas dégénérés. Dans des cas où par exemple la branche qui retourne sur elle-même 
		// ou arbre complètement renversé. En d'autres termes, la restitution proposée n'aurait 
		// pas permis à l'objet de conserver adéquatement sa forme dans ces cas. 
		// Nous avons eu une discussion avec le professeur qui à confirmer cette analyse et 
		// que notre logique était bonne. Nous allons détaillé au mieux cette partie.
		// À confirmer avec le prof au besoin, merci :-) 
		// ------------------------------------------------------
		
		vecteur_branche = node.p1.clone().sub(node.p0); // Mise à jour du vecteur branche
		var vecteur_branche_original_from_parent = node.original_vecteur_branche.clone();
		if (node.parentNode !== null){vecteur_branche_original_from_parent.applyMatrix4(node.parentNode.physics_matrix);}
		
		// Trouve la rotation nécessaire (axe et angle) pour passer du vecteur branche original
		// au vecteur branche actuel (après les déformations)
		var [axis_restitution, angle_restitution] = TP3.Geometry.findRotation(
			vecteur_branche_original_from_parent, 
			vecteur_branche
		);
		
		// L'axe de restitution (axis_restitution) est le pivot pour passer du vecteur original 
		// au vecteur actuel
		// Le vecteur direction_restitution est perpendiculaire à la rotation entre les deux vecteurs
		var direction_restitution = axis_restitution.clone().cross(vecteur_branche);
		var delta_restitution = vecteur_branche_original_from_parent.clone().sub(vecteur_branche);
		
		// Orienter en fonction de la **direction** de restitution vers la position originale
		direction_restitution.multiplyScalar( Math.sign(delta_restitution.dot(direction_restitution)))
		direction_restitution.normalize();

		// Formule énoncée dans la donnée du TP3 (intensité proportionnelle au carré de l'angle)
		var scalaire_restitution = Math.pow(angle_restitution, 2) * node.a0 * 1000;
		direction_restitution.multiplyScalar(scalaire_restitution); 
		
		// Ajout de la restitution à la vélocité
		node.vel.add(direction_restitution);
		// Finalement, application d'un amortissement pour réduire les oscillations
		node.vel.multiplyScalar(0.7);

		// ------ Propagation de l'animation aux nœuds enfants --------
		for (var i = 0; i < node.childNode.length; i++) {
			this.applyForces(node.childNode[i], dt, time);
		}
	}
}
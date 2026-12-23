TP3.Render = {
	drawTreeRough: function (rootNode, scene, alpha, radialDivisions = 8, leavesCutoff = 0.1, leavesDensity = 10, applesProbability = 0.05, matrix = new THREE.Matrix4()) {

		var maillages_arbre = [];
		var maillages_feuilles = [];
		var maillages_pommes = [];

		let stack = [rootNode];

		// Pour chaque branches...
		while (stack.length > 0) {
			var currentNode = stack.pop();

			// Calcul du vecteur de la branche
			var branche_vec = new THREE.Vector3(currentNode.p1.x - currentNode.p0.x ,
															currentNode.p1.y - currentNode.p0.y,
															currentNode.p1.z - currentNode.p0.z);

			var branche = new THREE.CylinderBufferGeometry(currentNode.a1, currentNode.a0, branche_vec.length(), radialDivisions);

			// Base de la branche au sol
			branche.translate(0, branche_vec.length()/2, 0);

			// Calcule rotation de la branche
			var v1 = new THREE.Vector3(0, 1, 0).normalize();
			var v2 = new THREE.Vector3(branche_vec.x, branche_vec.y, branche_vec.z).normalize();
			var [axis, angle] = TP3.Geometry.findRotation(v1, v2);
			var quaternion = new THREE.Quaternion().setFromAxisAngle(axis, angle);

			var rotation_quaternion = new THREE.Matrix4().makeRotationFromQuaternion(quaternion);

			// Appliquer la rotation
			branche.applyMatrix4(rotation_quaternion);

			// Placer au debut de la branche
			branche.translate(currentNode.p0.x, currentNode.p0.y, currentNode.p0.z);

			maillages_arbre.push(branche);

			// Ajouter des feuilles ici et Pommes ici
			// si branche rayon asser petit
			if (currentNode.a0 < alpha * leavesCutoff){

				// --- Feuilles ---
				for (var f = 0; f < leavesDensity; f++) {
					var feuille = new THREE.PlaneBufferGeometry(alpha, alpha);

					// Rotation aleatoire
					feuille.rotateX(Math.random() * (2 * Math.PI));
					feuille.rotateY(Math.random() * (2 * Math.PI));
					feuille.rotateZ(Math.random() * (2 * Math.PI));

					// Position aleatoire autour d'un cercle
					// (Position sur le rayon)
					var radius = alpha/2;
					var angle = Math.random() * Math.PI * 2;
					var x = radius * Math.cos(angle);
					var z =  radius * Math.sin(angle);
					var y = 0;

					// Branches terminales (qui n’ont pas d’enfant), laissez les feuilles
					// depasser la longueur de la branche de alpha.
					if (currentNode.childNode.length === 0){
						y = (alpha + branche_vec.length()) * Math.random();
					} else {
						y = branche_vec.length() * Math.random()
					}

					feuille.translate(x, y, z);

					// Deplacer selon la branche
					feuille.translate(0, branche_vec.length()/2, 0);
					feuille.applyMatrix4(rotation_quaternion);

					// Placer au debut de la branche
					feuille.translate(currentNode.p0.x, currentNode.p0.y, currentNode.p0.z);

					maillages_feuilles.push(feuille);
				}

				// --- Apples ---
				var apple_occuring = Math.random()

				if (apple_occuring <= applesProbability){

					var apple = new THREE.BoxBufferGeometry(alpha, alpha, alpha);

					// Mettre au bout de la branch
					apple.translate(currentNode.p1.x, currentNode.p1.y, currentNode.p1.z);
					maillages_pommes.push(apple);
				}

			}

			// Add child to evaluate
			for (let child_index = 0; child_index < currentNode.childNode.length; child_index++){
				stack.push(currentNode.childNode.at(child_index));
			}

		}

		// Merge Geometries ensembles
		const buffer_arbre = THREE.BufferGeometryUtils.mergeBufferGeometries(maillages_arbre, false);
		const buffer_feuilles = THREE.BufferGeometryUtils.mergeBufferGeometries(maillages_feuilles, false);
		const buffer_pommes = THREE.BufferGeometryUtils.mergeBufferGeometries(maillages_pommes, false);

		// Mesh pour assignation de shader
		const material_arbre = new THREE.MeshLambertMaterial({color: 0x8B5A2B});
		const material_feuilles = new THREE.MeshPhongMaterial({color: 0x3A5F0B});
		const material_pommes = new THREE.MeshPhongMaterial({color: 0x5F0B0B});

		const mesh_arbre = new THREE.Mesh( buffer_arbre, material_arbre );
		const mesh_feuilles = new THREE.Mesh( buffer_feuilles, material_feuilles );
		const mesh_pommes = new THREE.Mesh( buffer_pommes, material_pommes );

		mesh_arbre.applyMatrix4(matrix);
		mesh_feuilles.applyMatrix4(matrix);
		mesh_pommes.applyMatrix4(matrix);

		// shadow for fun
		mesh_arbre.receiveShadow = true;
		mesh_arbre.castShadow = true;
		mesh_feuilles.castShadow = true;
		mesh_pommes.castShadow = true;

		scene.add(mesh_arbre);
		scene.add(mesh_feuilles);
		scene.add(mesh_pommes);
	},

	drawTreeHermite: function (rootNode, scene, alpha, leavesCutoff = 0.1, leavesDensity = 10, applesProbability = 0.05, matrix = new THREE.Matrix4(), appleRadius = alpha / 2, leafShape = 'triangle', leafSize = alpha, leafDistance = alpha / 2, leafOverhang = alpha) {

		var maillages_arbre = new THREE.BufferGeometry();
		var maillages_feuilles = [];
		var maillages_pommes = [];

		let stack = [rootNode];

		const arbre_vertices = [];
		const arbre_faces_idx = [];

		var node_count = 0; 
		var feuille_count = 0; 
		var pomme_count = 0; 


		// -- Pour chaque branches... ---
		while (stack.length > 0) {
			var currentNode = stack.pop();
			currentNode.trunk_vertices_indices = [];
			currentNode.leaves_vertices_indices = [];
			currentNode.apple_vertices_indices = [];

			// Lier les sections ensemble
			for(let section = 0; section < currentNode.sections.length; section++){
		
				var currentSection = currentNode.sections.at(section);
				
				// Pour chaque point du segment...
				for(let point = 0; point < currentSection.length ; point++){
					const nbr_faces = currentSection.length;

					// Calcul l'index de depart des vertices de la branche
					var node_face_start_idx = node_count * (currentNode.sections.length - 1) * nbr_faces;
					if (node_count > 0)
					{
						node_face_start_idx += nbr_faces;
					}

					// Calcul index des vertices des sections du haut et du bas de la branche
					var bottom_idx_start = node_face_start_idx + (section * nbr_faces);
					var top_idx_start = node_face_start_idx + (section * nbr_faces) + nbr_faces;
					var currentVertex = currentSection.at(point);

					if ((currentNode.parentNode === null) || (section > 0)){
						currentNode.trunk_vertices_indices.push(arbre_vertices.length/3);
						arbre_vertices.push(currentVertex.x, currentVertex.y, currentVertex.z);

						if(currentNode.parentNode !== null)
						{
							top_idx_start -= nbr_faces; 
							bottom_idx_start -= nbr_faces;
						}
					}
					// Lier la premiere section avec la derniere section du parent.
					else if (section == 0){
						top_idx_start = bottom_idx_start; 
						bottom_idx_start = currentNode.parentNode.trunk_vertices_indices[currentNode.parentNode.trunk_vertices_indices.length-1] - nbr_faces + 1; 
					}

					// On ne fait pas de faces lorsqu'on est au dessus
					if (section < currentNode.sections.length-1) {
						
						//
						// triangle avec la pointe vers en haut
						arbre_faces_idx.push(bottom_idx_start + point,
											top_idx_start + (1 + point) % nbr_faces, 
											bottom_idx_start + (1 + point) % nbr_faces);
						//
						// triangle avec la pointe vers en bas
						arbre_faces_idx.push(bottom_idx_start + point, 
											top_idx_start + point,
											top_idx_start + (1 + point) % nbr_faces);
					}
				}
			}

			node_count ++ ; 

			// Pour les noeuds enfants
			for(let child_i =0 ; child_i < currentNode.childNode.length; child_i++){
				var child = currentNode.childNode.at(child_i);
				stack.push(child);
			} 

			// --- Ajout des feuilles et des pommes ---
			// Les feuilles doivent etre ajoutees de la meme facon que la modelisation approximative
			if (currentNode.a0 < alpha * leavesCutoff) {

				var branche_vec = new THREE.Vector3(currentNode.p1.x - currentNode.p0.x ,
												currentNode.p1.y - currentNode.p0.y,
												currentNode.p1.z - currentNode.p0.z);

				var v1 = new THREE.Vector3(0, 1, 0).normalize();
				var v2 = new THREE.Vector3(currentNode.p1.x - currentNode.p0.x, currentNode.p1.y - currentNode.p0.y, currentNode.p1.z - currentNode.p0.z).normalize();
				var [axis, angle] = TP3.Geometry.findRotation(v1, v2);
				var quaternion = new THREE.Quaternion().setFromAxisAngle(axis, angle);

				var rotation_quaternion = new THREE.Matrix4().makeRotationFromQuaternion(quaternion);

				// --- Feuilles ---
				for (var f = 0; f < leavesDensity; f++) {
					vertices = [];
					facesIdx = [];
					if (leafShape === 'square') {
						// Carre de cote leafSize : 4 sommets, 2 triangles
						// Centree sur son point d'accroche (tourne autour de son centre)
						vertices.push(-leafSize / 2, -leafSize / 2, 0);
						vertices.push(leafSize / 2, -leafSize / 2, 0);
						vertices.push(leafSize / 2, leafSize / 2, 0);
						vertices.push(-leafSize / 2, leafSize / 2, 0);
						facesIdx.push(0, 1, 2, 0, 2, 3);
					} else {
						// Centre sur son point d'accroche (tourne autour de son centre)
						vertices.push(-leafSize / 2, -leafSize / 2, 0);
						vertices.push(leafSize / 2, -leafSize / 2, 0);
						vertices.push(0, leafSize / 2, 0);
						facesIdx.push(0, 1, 2);
					}
					f32vertices = new Float32Array(vertices);
					var feuille = new THREE.BufferGeometry();
					feuille.setAttribute("position", new THREE.BufferAttribute(f32vertices, 3));
					feuille.setIndex(facesIdx);
					feuille.computeVertexNormals();

					// Rotation aleatoire
					feuille.rotateX(Math.random() * (360 * Math.PI / 180));
					feuille.rotateY(Math.random() * (360 * Math.PI / 180));
					feuille.rotateZ(Math.random() * (360 * Math.PI / 180));

					// Position aleatoire autour d'un cercle
					var radius = leafDistance;
					var angle = Math.random() * Math.PI * 2;
					var x = radius * Math.cos(angle);
					var z = radius * Math.sin(angle);
					var y = 0;


					// branches terminales (qui n’ont pas d’enfant), laissez les feuilles depasser la longueur de la branche de leafOverhang (alpha par defaut)
					if (currentNode.childNode.length === 0) {
						y = (leafOverhang + branche_vec.length()) * Math.random();
					} else {
						y = branche_vec.length() * Math.random()
					}

					feuille.translate(x, y, z);

					// Deplacer selon la branch
					feuille.translate(0, branche_vec.length() / 2, 0);
					feuille.applyMatrix4(rotation_quaternion);

					// Placer au debut de la branch
					feuille.translate(currentNode.p0.x, currentNode.p0.y, currentNode.p0.z);

					maillages_feuilles.push(feuille);

					// Indices des sommets de cette feuille dans le buffer fusionne
					var nbSommets = vertices.length / 3;
					for (var s = 0; s < nbSommets; s++) {
						currentNode.leaves_vertices_indices.push(feuille_count * nbSommets + s);
					}

					feuille_count ++; 
				}

				// --- Apples ---
				var apple_occuring = Math.random()

				if (apple_occuring <= applesProbability){

					var apple = new THREE.SphereBufferGeometry( appleRadius, 32, 16 );

					// Mettre au bout de la branch
					apple.translate(currentNode.p1.x, currentNode.p1.y, currentNode.p1.z);
					maillages_pommes.push(apple);

					for (var i = 0 ; i < apple.attributes.position.count; i++){
						currentNode.apple_vertices_indices.push(pomme_count * apple.attributes.position.count + i)
					}

					pomme_count ++ ; 

				}

			}
		}

		stack = [rootNode];
		while (stack.length > 0) {
			var currentNode = stack.pop();

			// --- Fermer les branche terminal ---
			
			if (currentNode.childNode.length === 0){
				var final_section = currentNode.sections.at(currentNode.sections.length-1)
				point_centre = currentNode.p1;

				for(let point_i = 0; point_i < final_section.length ; point_i++){
					currentPoint = final_section.at(point_i);
					if (point_i === final_section.length-1) {
						currentNextPoint = final_section.at(0);
					} else {
						currentNextPoint = final_section.at(point_i+1);
					}

					arbre_vertices.push(currentPoint.x, currentPoint.y, currentPoint.z);
					
					arbre_vertices.push(currentNode.p1.x, currentNode.p1.y, currentNode.p1.z);
					arbre_vertices.push(currentNextPoint.x, currentNextPoint.y, currentNextPoint.z);
					arbre_faces_idx.push(arbre_vertices.length/3 -3, 
										arbre_vertices.length/3 -2,
										arbre_vertices.length/3 -1 );
					currentNode.trunk_vertices_indices.push(arbre_vertices.length/3 -3, 
															arbre_vertices.length/3 -2,
															arbre_vertices.length/3 -1 );

				}
			}

			// Pour les noeuds enfants
			for(let child_i =0 ; child_i < currentNode.childNode.length; child_i++){
				var child = currentNode.childNode.at(child_i);
				stack.push(child);
			} 
		}


	 	//--- Fermer la base de l'arbre ici ---
		var base_section = rootNode.sections.at(0);

		for(let point_i = 0; point_i < base_section.length ; point_i++){
			var currentPoint = base_section.at(point_i);
			var currentNextPoint;
			if (point_i === base_section.length-1) {
				currentNextPoint = base_section.at(0);
			} else {
				currentNextPoint = base_section.at(point_i+1);
			}
			arbre_vertices.push(currentPoint.x, currentPoint.y, currentPoint.z);
			arbre_vertices.push(currentNextPoint.x, currentNextPoint.y, currentNextPoint.z);
			arbre_vertices.push(rootNode.p0.x, rootNode.p0.y, rootNode.p0.z);
			arbre_faces_idx.push(arbre_vertices.length/3 -3, 
								arbre_vertices.length/3 -2,
								arbre_vertices.length/3 -1 );
			
			rootNode.trunk_vertices_indices.push(arbre_vertices.length/3 -3, 
												arbre_vertices.length/3 -2,
												arbre_vertices.length/3 -1 );
		}

		// Ajout des vertices et de la liste de triangles (arbre_faces_idx)
		maillages_arbre.setAttribute("position", new THREE.BufferAttribute(new Float32Array(arbre_vertices), 3));
		maillages_arbre.setIndex(arbre_faces_idx);

		// interpolation de normals
		maillages_arbre.computeVertexNormals();

		// mergeBufferGeometries plante sur une liste vide (aucune feuille / pomme, p. ex. densite ou
		// probabilite a 0) : on retourne alors une geometrie vide.
		const fusionner = function (geometries) {
			if (geometries.length === 0) {
				const vide = new THREE.BufferGeometry();
				vide.setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3));
				vide.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(0), 3));
				return vide;
			}
			return THREE.BufferGeometryUtils.mergeBufferGeometries(geometries, false);
		};
		const buffer_feuilles = fusionner(maillages_feuilles);
		const buffer_pommes = fusionner(maillages_pommes);

		// Shaders
		const material_arbre = new THREE.MeshLambertMaterial({color: 0x8B5A2B});
		const material_feuilles = new THREE.MeshPhongMaterial({color: 0x3A5F0B});
		material_feuilles.side = THREE.DoubleSide;
		const material_pommes = new THREE.MeshPhongMaterial({color: 0x5F0B0B});

		// Mesh pour assignation de shader
		const mesh_arbre = new THREE.Mesh( maillages_arbre, material_arbre );
		const mesh_feuilles = new THREE.Mesh( buffer_feuilles, material_feuilles );
		const mesh_pommes = new THREE.Mesh( buffer_pommes, material_pommes );

		// shadow for fun
		mesh_arbre.receiveShadow = true;
		mesh_arbre.castShadow = true;
		mesh_feuilles.castShadow = true;
		mesh_pommes.castShadow = true;

		mesh_arbre.applyMatrix4(matrix);
		mesh_feuilles.applyMatrix4(matrix);
		mesh_pommes.applyMatrix4(matrix);

		scene.add(mesh_arbre);
		scene.add(mesh_feuilles);
		scene.add(mesh_pommes);

		return [maillages_arbre, buffer_feuilles, buffer_pommes]

	},

	updateTreeHermite: function (trunkGeometryBuffer, leavesGeometryBuffer, applesGeometryBuffer, rootNode) {
		
		let stack = [rootNode];

		while (stack.length > 0) {

			var currentNode = stack.pop();

			// Pour chaque indice d'un vertex du tronc
			for(var i = 0; i < currentNode.trunk_vertices_indices.length; ++i)
			{
				// Prend les coordonnes X, Y, Z du point selon l'indice du vertex.
				const vertex_data_index = currentNode.trunk_vertices_indices[i] * 3;
				var point = new THREE.Vector3(trunkGeometryBuffer[vertex_data_index],
											trunkGeometryBuffer[vertex_data_index + 1],
											trunkGeometryBuffer[vertex_data_index + 2])

				// Deplacer le point au centre du monde relatif a la branche
				vecteur_segment_branche = point.clone().sub(currentNode.prephysic_p0);

				// Applique le mouvement
				var node = currentNode;
				while (node !== null){
					vecteur_segment_branche.applyMatrix4(node.physics_matrix);
					node = node.parentNode; 
				}

				// Re-positionner relatif au monde
				vecteur_segment_branche.add(currentNode.p0);

				// Update X, Y, Z d'un vertex de trunkGeometryBuffer avec les nouvelle positions
				trunkGeometryBuffer[vertex_data_index] = vecteur_segment_branche.x;
				trunkGeometryBuffer[vertex_data_index + 1] = vecteur_segment_branche.y;
				trunkGeometryBuffer[vertex_data_index + 2] = vecteur_segment_branche.z;
			}

			// Pour chaque indice d'un vertex des feuilles
			for(var i = 0; i < currentNode.leaves_vertices_indices.length; ++i)
			{
				// Prend les coordonnes X, Y, Z du point selon l'indice du vertex.
				const vertex_data_index = currentNode.leaves_vertices_indices[i] * 3;
				var point = new THREE.Vector3(leavesGeometryBuffer[vertex_data_index],
					leavesGeometryBuffer[vertex_data_index + 1],
					leavesGeometryBuffer[vertex_data_index + 2])

				// Deplacer le point au centre du monde relatif a la branche
				vecteur_relatif_branche = point.clone().sub(currentNode.prephysic_p0);

				// Applique le mouvement
				var node = currentNode;
				while (node !== null){
					vecteur_relatif_branche.applyMatrix4(node.physics_matrix);
					node = node.parentNode; 
				}

				// Re-positionner relatif au monde
				vecteur_relatif_branche.add(currentNode.p0);

				// Update X, Y, Z d'un vertex de leavesGeometryBuffer avec les nouvelle positions
				leavesGeometryBuffer[vertex_data_index] = vecteur_relatif_branche.x;
				leavesGeometryBuffer[vertex_data_index + 1] = vecteur_relatif_branche.y;
				leavesGeometryBuffer[vertex_data_index + 2] = vecteur_relatif_branche.z;
			}

			// Pour chaque indice d'un vertex des pommes
			for(var i = 0; i < currentNode.apple_vertices_indices.length; ++i)
				{
					// Prend les coordonnes X, Y, Z du point selon l'indice du vertex.
					const vertex_data_index = currentNode.apple_vertices_indices[i] * 3;
					var point = new THREE.Vector3(applesGeometryBuffer[vertex_data_index],
						applesGeometryBuffer[vertex_data_index + 1],
						applesGeometryBuffer[vertex_data_index + 2])

					// Deplacer le point au centre du monde relatif a la branche
					vecteur_relatif_branche = point.clone().sub(currentNode.prephysic_p0);

					// Applique le mouvement
					var node = currentNode;
					while (node !== null){
						vecteur_relatif_branche.applyMatrix4(node.physics_matrix);
						node = node.parentNode; 
					}

					// Re-positionner relatif au monde
					vecteur_relatif_branche.add(currentNode.p0);

					// Update X, Y, Z d'un vertex de applesGeometryBuffer avec les nouvelle positions
					applesGeometryBuffer[vertex_data_index] = vecteur_relatif_branche.x;
					applesGeometryBuffer[vertex_data_index + 1] = vecteur_relatif_branche.y;
					applesGeometryBuffer[vertex_data_index + 2] = vecteur_relatif_branche.z;
				}
			
			for (let child_index = 0; child_index < currentNode.childNode.length; child_index++) {
				stack.push(currentNode.childNode.at(child_index));
			}
		}
	},

	drawTreeSkeleton: function (rootNode, scene, color = 0xffffff, matrix = new THREE.Matrix4()) {

		var stack = [];
		stack.push(rootNode);

		var points = [];

		while (stack.length > 0) {
			var currentNode = stack.pop();

			for (var i = 0; i < currentNode.childNode.length; i++) {
				stack.push(currentNode.childNode[i]);
			}

			points.push(currentNode.p0);
			points.push(currentNode.p1);

		}

		var geometry = new THREE.BufferGeometry().setFromPoints(points);
		var material = new THREE.LineBasicMaterial({ color: color });
		var line = new THREE.LineSegments(geometry, material);
		line.applyMatrix4(matrix);
		scene.add(line);

		return line.geometry;
	},

	updateTreeSkeleton: function (geometryBuffer, rootNode) {

		var stack = [];
		stack.push(rootNode);

		var idx = 0;
		while (stack.length > 0) {
			var currentNode = stack.pop();

			for (var i = 0; i < currentNode.childNode.length; i++) {
				stack.push(currentNode.childNode[i]);
			}
			geometryBuffer[idx * 6] = currentNode.p0.x;
			geometryBuffer[idx * 6 + 1] = currentNode.p0.y;
			geometryBuffer[idx * 6 + 2] = currentNode.p0.z;
			geometryBuffer[idx * 6 + 3] = currentNode.p1.x;
			geometryBuffer[idx * 6 + 4] = currentNode.p1.y;
			geometryBuffer[idx * 6 + 5] = currentNode.p1.z;

			idx++;
		}
	},


	drawTreeNodes: function (rootNode, scene, color = 0x00ff00, size = 0.05, matrix = new THREE.Matrix4()) {

		var stack = [];
		stack.push(rootNode);

		var points = [];

		while (stack.length > 0) {
			var currentNode = stack.pop();

			for (var i = 0; i < currentNode.childNode.length; i++) {
				stack.push(currentNode.childNode[i]);
			}

			points.push(currentNode.p0);
			points.push(currentNode.p1);

		}

		var geometry = new THREE.BufferGeometry().setFromPoints(points);
		var material = new THREE.PointsMaterial({ color: color, size: size });
		var points = new THREE.Points(geometry, material);
		points.applyMatrix4(matrix);
		scene.add(points);

	},


	drawTreeSegments: function (rootNode, scene, lineColor = 0xff0000, segmentColor = 0xffffff, orientationColor = 0x00ff00, matrix = new THREE.Matrix4()) {

		var stack = [];
		stack.push(rootNode);

		var points = [];
		var pointsS = [];
		var pointsT = [];

		while (stack.length > 0) {
			var currentNode = stack.pop();

			for (var i = 0; i < currentNode.childNode.length; i++) {
				stack.push(currentNode.childNode[i]);
			}

			const segments = currentNode.sections;
			for (var i = 0; i < segments.length - 1; i++) {
				points.push(TP3.Geometry.meanPoint(segments[i]));
				points.push(TP3.Geometry.meanPoint(segments[i + 1]));
			}
			for (var i = 0; i < segments.length; i++) {
				pointsT.push(TP3.Geometry.meanPoint(segments[i]));
				pointsT.push(segments[i][0]);
			}

			for (var i = 0; i < segments.length; i++) {

				for (var j = 0; j < segments[i].length - 1; j++) {
					pointsS.push(segments[i][j]);
					pointsS.push(segments[i][j + 1]);
				}
				pointsS.push(segments[i][0]);
				pointsS.push(segments[i][segments[i].length - 1]);
			}
		}

		var geometry = new THREE.BufferGeometry().setFromPoints(points);
		var geometryS = new THREE.BufferGeometry().setFromPoints(pointsS);
		var geometryT = new THREE.BufferGeometry().setFromPoints(pointsT);

		var material = new THREE.LineBasicMaterial({ color: lineColor });
		var materialS = new THREE.LineBasicMaterial({ color: segmentColor });
		var materialT = new THREE.LineBasicMaterial({ color: orientationColor });

		var line = new THREE.LineSegments(geometry, material);
		var lineS = new THREE.LineSegments(geometryS, materialS);
		var lineT = new THREE.LineSegments(geometryT, materialT);

		line.applyMatrix4(matrix);
		lineS.applyMatrix4(matrix);
		lineT.applyMatrix4(matrix);

		scene.add(line);
		scene.add(lineS);
		scene.add(lineT);

	}
}
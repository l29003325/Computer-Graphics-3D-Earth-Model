var gl;
var canvas;
var program;

var latN = 90;
var lonN = 180;
var hScale = 0.08;
var points = [];
var normals = [];
var texCoords = [];
var indices = [];

var heightData = null;
var imgW = 0;
var imgH = 0;
var earthImage = null;
var pending = 2;

var theta = 0;
var mvLoc;

window.onload = function init(){
    canvas = document.getElementById("gl-canvas");
    gl = WebGLUtils.setupWebGL(canvas);
    if(!gl){ alert("WebGL isn't available"); }

    gl.viewport(0,0,canvas.width, canvas.height);
    gl.clearColor(0.0,0.0,0.0,1.0);
    gl.enable(gl.DEPTH_TEST);

    program = initShaders(gl, "vertex-shader", "fragment-shader");
    gl.useProgram(program);

    program = initShaders(gl, "vertex-shader", "fragment-shader");
    gl.useProgram(program);

    loadHeightMap("heightmap.jpg", imageReady);
    loadEarthImage("earth.jpg", imageReady);
};

function imageReady(){
    pending--;
    if(pending > 0) return;

    buildSphere();
    sendBuffers();
    setupUniforms();
    if(earthImage) configureTexture(earthImage);
    render();
}

function loadHeightMap(src, callback){
    var image = new Image();
    image.onload = function () {
        var c = document.createElement("canvas");
        c.width = image.width;  c.height = image.height;
        var ctx = c.getContext("2d");
        ctx.drawImage(image, 0, 0);
        heightData = ctx.getImageData(0, 0, c.width, c.height).data;
        imgW = c.width;  imgH = c.height;
        callback();
    };
    image.onerror = function () {
        console.log(src + "를 찾을 수 없어 평평한 구로 그립니다.");
        callback();
    };
    image.src = src;
}

function loadEarthImage(src, callback){
    var image = new Image();
    image.onload = function () { earthImage = image; callback(); };
    image.onerror = function () {
        console.log(src + "를 찾을 수 없습니다.");
        callback();
    };
    image.src = src;
}

function getHeight(lat, lon) {
    if (!heightData) return 0.0;
    var x = Math.min(imgW - 1, Math.floor((lon + 180) / 360 * imgW));
    var y = Math.min(imgH - 1, Math.floor((90 - lat) / 180 * imgH));
    return heightData[4 * (y * imgW + x)] / 255.0;
}

function buildSphere(){
    for(var i = 0;i <= latN; i++){
        var lat = 90 - 180 * i / latN;
        var phi = radians(90-lat);
        for(var j = 0; j <= lonN; j++){
            var lon = -180 + 360 * j / lonN;
            var th = radians(lon);
            
            var h = getHeight(lat, lon);
            if (j == 0) h0 = h;
            if (j == lonN) h = h0;
            if (i == 0 || i == latN) h = getHeight(lat, 0);

            var r = 1.0 + hScale * h;
            points.push(vec3(r * Math.sin(phi) * Math.sin(th),
                             r * Math.cos(phi),
                             r * Math.sin(phi) * Math.cos(th)));
            texCoords.push(vec2(j / lonN, 1 - i / latN));
        }  
    }

    for(var i = 0; i < latN; i++){
        for(var j = 0; j < lonN; j++){
            var a = i * (lonN + 1) + j;
            var b = a + lonN + 1;
            indices.push(a, b, a+1, b, b+1, a+1);
        }
    }
    computeNormals();
}

function computeNormals(){
    var acc = [];
    for(var v = 0; v < points.length; v++) acc.push(vec3(0,0,0));

    for(var t = 0; t < indices.length; t+=3){
        var i0 = indices[t];
        var i1 = indices[t+1];
        var i2 = indices[t+2];
        var fn = cross(subtract(points[i1], points[i0]),
                       subtract(points[i2], points[i0]));
        acc[i0] = add(acc[i0], fn);
        acc[i1] = add(acc[i1], fn);
        acc[i2] = add(acc[i2], fn);
    }

    for(var i = 0; i <= latN; i++){
        var row = i * (lonN + 1);
        if(i ==0 || i == latN){
            var s = vec3(0,0,0);
            for(var j = 0; j <= lonN; j++) s = add(s, acc[row + j]);
            for (var j = 0; j <= lonN; j++) acc[row + j] = s;
        } else{
            var s2 = add(acc[row], acc[row + lonN]);
            acc[row] = s2;  acc[row + lonN] = s2;
        }
    }
    for (var v = 0; v < acc.length; v++) normals.push(normalize(acc[v]));
}

function loadAttribute(name, data, size){
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(data), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(program, name);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(loc);
}

function sendBuffers(){
    loadAttribute("vPosition", points, 3);
    loadAttribute("vNormal",   normals, 3);
    loadAttribute("vTexCoord", texCoords, 2);

    var iBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
}

function isPowerOfTwo(n){return (n & (n - 1)) == 0;}

function configureTexture(image){
    var texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);

    if(isPowerOfTwo(image.width) && isPowerOfTwo(image.height)){
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }else{
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

function setupUniforms(){
    mvLoc = gl.getUniformLocation(program, "modelViewMatrix");

    var proj = perspective(45, canvas.width/canvas.height, 0.1, 10.0);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, "projectionMatrix"),
                        false, flatten(proj));
    
    gl.activeTexture(gl.TEXTUER0);
    gl.uniform1i(gl.getUniformLocation(program, "texture"), 0);

    gl.uniform3fv(gl.getUniformLocation(program, "lightDirection"),
                  flatten(vec3(-1.0, 0.0, 0.0)));
}

function render(){
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    theta += 0.05;

    var view = lookAt(vec3(0.0, 0.0, 3.0),
                      vec3(0.0, 0.0, 0.0),
                      vec3(0.0, 1.0, 0.0));
    var model = rotateY(theta);
    gl.uniformMatrix4fv(mvLoc, false, flatten(mult(view, model)));

    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    requestAnimFrame(render);
}
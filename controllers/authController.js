const { check, validationResult } = require('express-validator');
const User = require('../models/User');
const bcrypt = require('bcryptjs');
const sendGrid = require('@sendgrid/mail');
const { firstNameValidation, lastNameValidation, emailValidation, passwordValidation, confirmPasswordValidation, userTypeValidation, termsValidation } = require('./validations');

const MILLIS_IN_MINUTE = 60 * 1000;
const SEND_GRID_KEY = process.env.SENDGRID_API_KEY; // Add your key here
sendGrid.setApiKey(SEND_GRID_KEY);

exports.getLogin = (req, res, next) => {
  res.render('auth/login', {pageTitle: 'Login', isLoggedIn: false});
}

exports.getForgotPassword = (req, res, next) => {
  res.render('auth/forgot', {pageTitle: 'Forgot Password', isLoggedIn: false});
}

exports.getResetPassword = (req, res, next) => {
  const {email} = req.query;
  res.render('auth/reset_password', {
    pageTitle: 'Reset Password',
    isLoggedIn: false,
    email: email,
  });
}

exports.postResetPassword = [
  passwordValidation,
  confirmPasswordValidation,
  
  async (req, res, next) => {
  const {email, otp, password, confirm_password} = req.body;
  const errors = validationResult(req);
    
  if (!errors.isEmpty()) {
    return res.status(422).render('auth/reset_password', 
      {
        pageTitle: 'Reset Password',
        isLoggedIn: false,
        email: email,
        errorMessages: errors.array().map(err => err.msg),
      })
  }

  try {
    console.log(req.body);
    const user = await User.findOne({email});
    if (!user) {
      throw new Error('User not found');
    } else if (user.otpExpiry < Date.now()) {
      throw new Error('OTP Expired');
    } else if (user.otp !== otp) {
      throw new Error('OTP does not match');
    }

    const hashedPassword = bcrypt.hash(password, 12);
    user.password = (await hashedPassword).toString();
    user.otp = undefined;
    user.otpExpiry = undefined;
    await user.save();

    res.redirect("/login");

  } catch (err) {
    console.log(err);
    res.render('auth/reset_password', {
      pageTitle: 'Reset Password',
      isLoggedIn: false,
      email: email,
      errorMessages: [err.message]
    });
  }

}]

exports.postForgotPassword = async (req, res, next) => {
  const {email} = req.body;
  try {
    const user = await User.findOne({email});
    if (!user) {
      throw new Error('User not found');
    }
    
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.otp = otp;
    user.otpExpiry = Date.now() + 20 * MILLIS_IN_MINUTE;
    await user.save();

    // Log OTP to console for development (remove in production)
    console.log('========================================');
    console.log(`OTP for ${email}: ${otp}`);
    console.log('========================================');

    const forgotEmail = {
      to: email,
      from: process.env.FROM_EMAIL,
      subject: 'Here is your OTP to reset your Password',
      html: `<h1> OTP is: ${otp}</h1>
      <p> Enter this OTP on <a href="http://localhost:3001/reset-password?email=${email}">Reset Password</a> page. </p>
      `
    };

    // Send email in background (non-blocking)
    // Don't let email failures prevent OTP generation
    sendGrid.send(forgotEmail)
      .then(() => {
        console.log(`Email sent successfully to ${email}`);
      })
      .catch(emailErr => {
        // Log email error but don't block the process
        console.log('Email sending failed (forgot password):', emailErr.message);
        console.log('Note: Check your SendGrid API key. OTP is logged above for development.');
      });
    
    res.redirect(`/reset-password?email=${email}`);
  } catch (err) {
    res.render('auth/forgot', {
      pageTitle: 'Forgot Password',
      isLoggedIn: false,
      errorMessages: [err.message]
    });
  }
}

exports.getSignup = (req, res, next) => {
  res.render('auth/signup', {pageTitle: 'Login', isLoggedIn: false});
}

exports.postLogin = async (req, res, next) => {
  const {email, password} = req.body;
  console.log(email, password);
  try {
    const user = await User.findOne({email});
    if (!user) {
      throw new Error('User not found');
    }

    const isMatch = await bcrypt.compare(password, user.password);
    console.log(user, isMatch);
    if (!isMatch) {
      throw new Error('Password does not match');
    }

    req.session.isLoggedIn = true;
    // Convert user to plain object and stringify ObjectId to avoid BSON version issues
    const userObj = user.toObject();
    userObj._id = userObj._id.toString();
    req.session.user = userObj;
    
    console.log('Before session save - Session:', {
      isLoggedIn: req.session.isLoggedIn,
      hasUser: !!req.session.user,
      userType: req.session.user?.userType,
      sessionID: req.sessionID
    });
    
    // Save session and wait for it to complete before redirecting
    await new Promise((resolve, reject) => {
      req.session.save((err) => {
        if (err) {
          console.error('Session save error:', err);
          reject(err);
        } else {
          console.log('After session save - Session:', {
            isLoggedIn: req.session.isLoggedIn,
            hasUser: !!req.session.user,
            userType: req.session.user?.userType,
            sessionID: req.sessionID
          });
          resolve();
        }
      });
    });

    res.redirect("/");

  } catch(err) {
    res.render('auth/login', {
      pageTitle: 'Login',
      isLoggedIn: false,
      errorMessages: [err.message]
    });
  }
}

exports.postSignup = [
  firstNameValidation,
  lastNameValidation,
  emailValidation,
  passwordValidation,
  confirmPasswordValidation,
  userTypeValidation,
  termsValidation,
  
  async (req, res, next) => {
    console.log('User came for signup: ', req.body);
    const errors = validationResult(req);
    
    if (!errors.isEmpty()) {
      return res.status(422).render('auth/signup', 
        {
          pageTitle: 'Login', 
          isLoggedIn: false,
          errorMessages: errors.array().map(err => err.msg),
          oldInput: req.body,
        })
    }
    const {firstName, lastName, email, password, userType} = req.body;

    try {
      const hashedPassword = await bcrypt.hash(password, 12);
      const user = new User({
        firstName, lastName, email, password: hashedPassword, userType
      });
      await user.save();

      // Send welcome email in background (non-blocking)
      // Don't let email failures prevent successful signup
      const welcomeEmail = {
        to: email,
        from: process.env.FROM_EMAIL,
        subject: 'Welcome to Apna airbnb !!!',
        html: `<h1> Welcome ${firstName} ${lastName} Please book your first vacation home with us.</h1>`
      };

      sendGrid.send(welcomeEmail).catch(emailErr => {
        // Log email error but don't block signup
        console.log('Email sending failed:', emailErr.message);
      });

      // Redirect to login page after successful signup
      return res.redirect("/login");
    } catch (err) {
      return res.status(422).render('auth/signup', 
        {
          pageTitle: 'Login', 
          isLoggedIn: false,
          errorMessages: [err.message],
          oldInput: req.body,
        })
    }
  }
];

exports.postLogout = (req, res, next) => {
  req.session.destroy();
  res.redirect("/login");
}